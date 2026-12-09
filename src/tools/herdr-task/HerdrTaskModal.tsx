import { useEffect, useMemo, useState } from 'react';
import type { ToolModalProps } from '@/src/core/types';
import { proposeBranch } from './branchName';
import { herdrApi } from './client';
import {
  isValidBranch,
  type BranchInfo,
  type HerdrAppResult,
  type HerdrLaunchResult,
} from './nativeHost';
import styles from './HerdrTaskModal.module.css';

export const DEFAULT_REPO = '~/Workspace/react-web-app';

/** Where the task opens: the Herdr desktop app or the Herdr TUI. */
export type HerdrTarget = 'app' | 'tui';
export const DEFAULT_TARGET: HerdrTarget = 'app';

type HostState =
  | { kind: 'checking' }
  | { kind: 'missing' }
  | { kind: 'ready'; herdr: string | null; herdrApp: string | null; version: number }
  | { kind: 'error'; message: string };

type LaunchState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done-tui'; result: HerdrLaunchResult }
  | { kind: 'done-app'; result: HerdrAppResult }
  | { kind: 'error'; message: string };

type SuggestState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; branch: string }
  | { kind: 'error'; message: string };

type InfoState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; info: BranchInfo }
  | { kind: 'error'; message: string };

const SOURCE_HINT = {
  link: 'Rama enlazada en la tarea.',
  labels: 'Tipo y ámbito según las etiquetas tp: / pr:; descripción en inglés escrita por Claude.',
  title: 'Sin etiqueta tp:, el tipo se deduce del título; descripción en inglés escrita por Claude.',
} as const;

/** Connector version that writes English branch names (`suggest-branch`). */
const APP_HOST_VERSION = 3;

function describeBranch(info: BranchInfo): { text: string; tone: 'muted' | 'warn' | 'error' } {
  if (info.isMain) {
    return { text: 'La rama está en el checkout principal: cámbiala allí antes.', tone: 'error' };
  }
  if (info.worktree) return { text: `Ya tiene worktree: se abre ${info.path}.`, tone: 'warn' };
  if (info.pathTaken) return { text: `${info.path} ya existe y no es su worktree.`, tone: 'error' };
  if (info.local) return { text: `La rama ya existe en local: worktree en ${info.path}.`, tone: 'warn' };
  if (info.remote) {
    return { text: `La rama existe en origin: se sigue en un worktree en ${info.path}.`, tone: 'warn' };
  }
  const unknown = info.remote === null ? ' (no se ha podido consultar origin)' : '';
  return { text: `Rama nueva desde origin/main${unknown}: ${info.path}`, tone: 'muted' };
}

const HOW_TEXT: Record<HerdrAppResult['how'], string> = {
  existing: 'worktree que ya existía',
  local: 'worktree nuevo de la rama local',
  remote: 'worktree nuevo siguiendo la rama de origin',
  new: 'rama y worktree nuevos desde origin/main',
};

export function HerdrTaskModal({ task, config, onClose }: ToolModalProps) {
  const repoPath =
    typeof config.repoPath === 'string' && config.repoPath.trim()
      ? config.repoPath.trim()
      : DEFAULT_REPO;
  const target: HerdrTarget = config.target === 'tui' ? 'tui' : DEFAULT_TARGET;
  const proposal = useMemo(() => proposeBranch(task), [task]);

  const [host, setHost] = useState<HostState>({ kind: 'checking' });
  const [launch, setLaunch] = useState<LaunchState>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);
  const [branch, setBranch] = useState(proposal.branch);
  const [info, setInfo] = useState<InfoState>({ kind: 'idle' });
  const [suggest, setSuggest] = useState<SuggestState>({ kind: 'idle' });
  /** The person typed in the field: Claude's suggestion no longer replaces it. */
  const [edited, setEdited] = useState(false);

  const extensionId = browser.runtime.id;
  const installCommand = `./native-host/install.sh ${extensionId}`;
  const taskUrl = task.taskId ? `https://kanbanflow.com/t/${task.taskId}` : null;
  const trimmedBranch = branch.trim();
  const branchValid = isValidBranch(trimmedBranch);
  // Hosts installed before the app mode / English branch names.
  const outdatedHost = host.kind === 'ready' && host.version < APP_HOST_VERSION;
  const hostReady = host.kind === 'ready' && !(target === 'app' && outdatedHost);

  useEffect(() => {
    let cancelled = false;
    herdrApi
      .ping()
      .then((res) => {
        if (cancelled) return;
        setHost(
          res.installed
            ? {
                kind: 'ready',
                herdr: res.herdr,
                herdrApp: res.herdrApp ?? null,
                version: res.version,
              }
            : { kind: 'missing' },
        );
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setHost({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // English description for the branch, written by Claude through the host.
  useEffect(() => {
    if (target !== 'app' || !hostReady || proposal.source === 'link' || !task.title.trim()) {
      return;
    }
    let cancelled = false;
    setSuggest({ kind: 'loading' });
    herdrApi
      .suggestBranch(task.title, task.descriptionText)
      .then((res) => {
        if (cancelled) return;
        const suggested = `${proposal.prefix}${res.description}`;
        setSuggest({ kind: 'done', branch: suggested });
        setBranch((current) => (current === proposal.branch ? suggested : current));
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSuggest({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- strings, not the task object
  }, [target, hostReady, proposal.source, proposal.prefix, proposal.branch, task.title, task.descriptionText]);

  // What creating the worktree of this branch would do (debounced).
  useEffect(() => {
    if (target !== 'app' || !hostReady || !branchValid) {
      setInfo({ kind: 'idle' });
      return;
    }
    let cancelled = false;
    setInfo({ kind: 'loading' });
    const timer = window.setTimeout(() => {
      herdrApi
        .branchInfo(repoPath, trimmedBranch)
        .then((res) => {
          if (!cancelled) setInfo({ kind: 'ready', info: res });
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setInfo({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
          }
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [target, hostReady, branchValid, repoPath, trimmedBranch]);

  const branchBlocked =
    info.kind === 'ready' && (info.info.isMain || info.info.pathTaken);
  const canRun =
    !!task.taskId &&
    hostReady &&
    launch.kind !== 'running' &&
    (target === 'tui' ||
      (branchValid && !branchBlocked && (suggest.kind !== 'loading' || edited)));

  async function run() {
    if (!task.taskId || !canRun) return;
    setLaunch({ kind: 'running' });
    try {
      if (target === 'app') {
        const result = await herdrApi.launchApp(task.taskId, repoPath, trimmedBranch);
        setLaunch({ kind: 'done-app', result });
      } else {
        const result = await herdrApi.launch(task.taskId, repoPath);
        setLaunch({ kind: 'done-tui', result });
      }
    } catch (err) {
      setLaunch({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const done = launch.kind === 'done-app' || launch.kind === 'done-tui';
  const branchStatus = info.kind === 'ready' ? describeBranch(info.info) : null;

  return (
    <div className={styles.root}>
      <div className={styles.section}>
        <div className={styles.sectionTitle}>Tarea</div>
        <p className={styles.taskTitle}>{task.title || 'Sin título'}</p>
        {taskUrl ? (
          <a className={styles.mono} href={taskUrl} target="_blank" rel="noreferrer">
            {taskUrl}
          </a>
        ) : (
          <div className={styles.error}>
            No se ha detectado el ID de la tarea. Cierra la tarea, vuelve a abrirla desde el
            tablero e inténtalo de nuevo.
          </div>
        )}
      </div>

      {target === 'app' ? (
        <div className={styles.section}>
          <label className={styles.sectionTitle} htmlFor="okt-herdr-branch">
            Rama
          </label>
          <input
            id="okt-herdr-branch"
            className={styles.input}
            value={branch}
            spellCheck={false}
            autoComplete="off"
            disabled={launch.kind === 'running'}
            onChange={(e) => {
              setEdited(true);
              setBranch(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void run();
            }}
          />
          {!branchValid && trimmedBranch ? (
            <p className={styles.fieldError}>Nombre de rama no válido.</p>
          ) : suggest.kind === 'loading' && !edited ? (
            <p className={styles.muted}>
              <span className={styles.spinner} />
              Claude está escribiendo la descripción en inglés…
            </p>
          ) : suggest.kind === 'error' && !edited ? (
            <p className={styles.fieldWarn}>
              No se ha podido traducir ({suggest.message}). Escribe la descripción en inglés.
            </p>
          ) : (
            <p className={styles.muted}>
              {trimmedBranch === proposal.branch && proposal.source === 'link'
                ? SOURCE_HINT.link
                : suggest.kind === 'done' && trimmedBranch === suggest.branch
                  ? SOURCE_HINT[proposal.source]
                  : 'Formato: tipo/ámbito-descripción en inglés (fix/app-…, feat/web-…).'}
            </p>
          )}
          {info.kind === 'loading' ? (
            <p className={styles.muted}>
              <span className={styles.spinner} />
              Comprobando la rama…
            </p>
          ) : null}
          {branchStatus ? (
            <p
              className={
                branchStatus.tone === 'error'
                  ? styles.fieldError
                  : branchStatus.tone === 'warn'
                    ? styles.fieldWarn
                    : styles.muted
              }
            >
              {branchStatus.text}
            </p>
          ) : null}
          {info.kind === 'error' ? <p className={styles.fieldError}>{info.message}</p> : null}
        </div>
      ) : null}

      {target === 'app' ? (
        <p className={styles.explain}>
          Crea el worktree de la rama a partir de <code>{repoPath}</code> en la carpeta de
          worktrees de la app de Herdr y le abre un space: Claude a la izquierda y, a la derecha,
          la copia de ficheros locales y dependencias, <code>yarn install</code> y Metro.
        </p>
      ) : (
        <p className={styles.explain}>
          Abre una pestaña nueva en el workspace de Herdr TUI de <code>{repoPath}</code>, arranca
          Claude y le pide <code>/herdr-task {taskUrl ?? '<tarea>'}</code>. Claude te preguntará
          el nombre de la rama y lo que necesite en esa pestaña.
        </p>
      )}

      {host.kind === 'checking' ? (
        <p className={styles.muted}>
          <span className={styles.spinner} />
          Comprobando el conector local…
        </p>
      ) : null}

      {host.kind === 'error' ? <div className={styles.error}>{host.message}</div> : null}

      {host.kind === 'missing' || (target === 'app' && outdatedHost) ? (
        <div className={styles.warn}>
          {host.kind === 'missing' ? (
            <>
              <strong>Falta el conector local.</strong> La extensión no puede lanzar programas por
              sí sola: instala el conector una vez desde la carpeta de OpoKanbanTools y recarga la
              extensión.
            </>
          ) : (
            <>
              <strong>El conector local está desactualizado</strong> para la app de Herdr: vuelve
              a instalarlo desde la carpeta de OpoKanbanTools.
            </>
          )}
          <div className={styles.commandRow}>
            <code className={styles.command}>{installCommand}</code>
            <button type="button" className={styles.button} onClick={() => void copyCommand()}>
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <span className={styles.muted}>
            Para otro navegador añade <code>brave</code>, <code>edge</code>, <code>arc</code>…
            al final.
          </span>
        </div>
      ) : null}

      {host.kind === 'ready' && target === 'tui' && !host.herdr ? (
        <div className={styles.warn}>
          El conector no encuentra el comando <code>herdr</code>. Vuelve a ejecutar el instalador
          con Herdr instalado.
        </div>
      ) : null}

      {host.kind === 'ready' && target === 'app' && !outdatedHost && !host.herdrApp ? (
        <div className={styles.warn}>
          El conector no encuentra la app de Herdr. Instálala (Herdr.app) y vuelve a ejecutar el
          instalador.
        </div>
      ) : null}

      {launch.kind === 'error' ? <div className={styles.error}>{launch.message}</div> : null}

      {launch.kind === 'done-tui' ? (
        <div className={styles.ok}>
          Claude se está abriendo en Herdr (agente <code>{launch.result.agent}</code>, panel{' '}
          <code>{launch.result.pane}</code>). Cambia a Herdr para seguir.
        </div>
      ) : null}

      {launch.kind === 'done-app' ? (
        <div className={styles.ok}>
          {launch.result.reused ? (
            <>
              El worktree de <code>{launch.result.branch}</code> ya tenía un space en Herdr: se ha
              mostrado.
            </>
          ) : (
            <>
              Space <code>{launch.result.branch}</code> abierto en Herdr ({HOW_TEXT[launch.result.how]}
              ) con Claude y el setup en marcha. Cambia a Herdr para seguir.
            </>
          )}
          <div className={styles.mono}>{launch.result.path}</div>
        </div>
      ) : null}

      <div className={styles.footer}>
        <button type="button" className={styles.button} onClick={onClose}>
          {done ? 'Cerrar' : 'Cancelar'}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          disabled={!canRun}
          onClick={() => void run()}
        >
          {launch.kind === 'running'
            ? 'Abriendo…'
            : done
              ? 'Abrir otra vez'
              : target === 'app'
                ? 'Crear worktree y abrir en Herdr'
                : 'Abrir en Herdr TUI con Claude'}
        </button>
      </div>
    </div>
  );
}
