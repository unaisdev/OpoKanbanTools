import { useEffect, useMemo, useRef, useState } from 'react';
import type { ToolModalProps } from '@/src/core/types';
import { proposeBranch } from './branchName';
import { herdrApi, saveRepoPath } from './client';
import {
  isValidBase,
  isValidBranch,
  type BaseBranches,
  type BranchInfo,
  type HerdrAppResult,
  type HerdrLaunchResult,
  type KnownRepo,
} from './nativeHost';
import styles from './HerdrTaskModal.module.css';

/** Empty: each machine picks its own checkout. The old shared default is only recognized to replace it. */
export const DEFAULT_REPO = '';
const LEGACY_REPO = '~/Workspace/react-web-app';

type ReposState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; repos: KnownRepo[] }
  | { kind: 'error'; message: string };

function configuredRepo(config: Record<string, unknown>): string {
  return typeof config.repoPath === 'string' ? config.repoPath.trim() : '';
}

function configuredOrca(config: Record<string, unknown>): string {
  return typeof config.orcaPath === 'string' ? config.orcaPath.trim() : '';
}

/** The board's app, wherever this machine cloned it. Two clones means the person picks. */
function isBoardRepo(repo: KnownRepo): boolean {
  return repo.name === 'react-web-app' || repo.remote.toLowerCase().endsWith('/react-web-app');
}

/** Where the task opens. Another manager is a new value plus a host action. */
export type OpenTarget = 'app' | 'tui' | 'orca';
export const DEFAULT_TARGET: OpenTarget = 'app';

type HostState =
  | { kind: 'checking' }
  | { kind: 'missing' }
  | {
      kind: 'ready';
      herdr: string | null;
      herdrApp: string | null;
      orca: string | null;
      version: number;
    }
  | { kind: 'error'; message: string };

type LaunchState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done-tui'; result: HerdrLaunchResult }
  | { kind: 'done-app'; result: HerdrAppResult }
  | { kind: 'done-orca'; result: HerdrAppResult }
  | { kind: 'error'; message: string };

type SuggestState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; branch: string }
  | { kind: 'error'; message: string };

type BasesState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; bases: BaseBranches }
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

const FALLBACK_BASE = 'origin/main';

/** Connector version with the base branch (`list-branches`, `base`). */
const APP_HOST_VERSION = 4;
/** Connector version that can open a worktree in Orca. */
const ORCA_HOST_VERSION = 5;

/** The branch already exists (worktree, local or remote): the base is not used. */
function branchExists(info: BranchInfo): boolean {
  return info.worktree || info.local || info.remote === true;
}

function describeBranch(
  info: BranchInfo,
  base: string,
  target: OpenTarget,
): { text: string; tone: 'muted' | 'warn' | 'error' } {
  if (info.isMain) {
    return { text: 'La rama está en el checkout principal: cámbiala allí antes.', tone: 'error' };
  }
  if (target === 'orca') {
    if (info.worktree) {
      return {
        text: `La rama ya está en ${info.path}. Si es un worktree de Orca se abre; si lo tiene otro gestor, hay que soltarla allí.`,
        tone: 'warn',
      };
    }
    if (info.local) return { text: 'La rama ya existe en local: Orca abre un worktree de ella.', tone: 'warn' };
    if (info.remote) {
      return { text: 'La rama existe en origin: Orca abre un worktree siguiéndola.', tone: 'warn' };
    }
    const unknown = info.remote === null ? ' (no se ha podido consultar origin)' : '';
    return { text: `Rama nueva desde ${base}${unknown}. Orca crea el worktree.`, tone: 'muted' };
  }
  if (info.worktree) return { text: `Ya tiene worktree: se abre ${info.path}.`, tone: 'warn' };
  if (info.pathTaken) return { text: `${info.path} ya existe y no es su worktree.`, tone: 'error' };
  if (info.local) return { text: `La rama ya existe en local: worktree en ${info.path}.`, tone: 'warn' };
  if (info.remote) {
    return { text: `La rama existe en origin: se sigue en un worktree en ${info.path}.`, tone: 'warn' };
  }
  const unknown = info.remote === null ? ' (no se ha podido consultar origin)' : '';
  return { text: `Rama nueva desde ${base}${unknown}: ${info.path}`, tone: 'muted' };
}

function howText(result: HerdrAppResult): string {
  switch (result.how) {
    case 'existing':
      return 'worktree que ya existía';
    case 'local':
      return 'worktree nuevo de la rama local';
    case 'remote':
      return 'worktree nuevo siguiendo la rama de origin';
    case 'new':
      return `rama y worktree nuevos desde ${result.base ?? FALLBACK_BASE}`;
  }
}

export function HerdrTaskModal({ task, config, onClose }: ToolModalProps) {
  const storedRepo = configuredRepo(config);
  const untouchedRepo = storedRepo === '' || storedRepo === LEGACY_REPO;
  const orcaPath = configuredOrca(config);
  const [repoDraft, setRepoDraft] = useState(untouchedRepo ? '' : storedRepo);
  const [repos, setRepos] = useState<ReposState>({ kind: 'idle' });
  const [repoSettled, setRepoSettled] = useState(!untouchedRepo);
  const savedRepo = useRef(untouchedRepo ? '' : storedRepo);
  const repoPath = repoDraft.trim();
  const target: OpenTarget =
    config.target === 'tui' || config.target === 'orca' || config.target === 'app'
      ? config.target
      : DEFAULT_TARGET;
  const needsBranch = target !== 'tui';
  const proposal = useMemo(() => proposeBranch(task), [task]);

  const [host, setHost] = useState<HostState>({ kind: 'checking' });
  const [launch, setLaunch] = useState<LaunchState>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);
  const [branch, setBranch] = useState(proposal.branch);
  const [info, setInfo] = useState<InfoState>({ kind: 'idle' });
  const [suggest, setSuggest] = useState<SuggestState>({ kind: 'idle' });
  const [bases, setBases] = useState<BasesState>({ kind: 'idle' });
  /** Typed base; empty means origin's default branch. */
  const [base, setBase] = useState('');

  const extensionId = browser.runtime.id;
  const installCommand = `./native-host/install.sh ${extensionId}`;
  const taskUrl = task.taskId ? `https://kanbanflow.com/t/${task.taskId}` : null;
  const trimmedBranch = branch.trim();
  const branchValid = isValidBranch(trimmedBranch);
  const outdatedHost =
    host.kind === 'ready' &&
    ((target === 'app' && host.version < APP_HOST_VERSION) ||
      (target === 'orca' && host.version < ORCA_HOST_VERSION));
  const hostReady = host.kind === 'ready' && !outdatedHost;
  const defaultBase = bases.kind === 'ready' ? bases.bases.default : FALLBACK_BASE;
  const effectiveBase = base.trim() || defaultBase;
  const baseValid = isValidBase(effectiveBase);
  const baseKnown = bases.kind !== 'ready' || bases.bases.branches.includes(effectiveBase);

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
                orca: res.orca ?? null,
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

  // Orca's checkouts on this machine. A path nobody chose yet is filled when there is one clone of the board repo.
  useEffect(() => {
    if (!hostReady) return;
    let cancelled = false;
    setRepos({ kind: 'loading' });
    herdrApi
      .listRepos(orcaPath)
      .then((list) => {
        if (cancelled) return;
        setRepos({ kind: 'ready', repos: list.repos });
        if (!untouchedRepo) {
          setRepoSettled(true);
          return;
        }
        const matches = list.repos.filter(isBoardRepo);
        const match = matches.length === 1 ? matches[0] : undefined;
        if (match) {
          savedRepo.current = match.path;
          setRepoDraft(match.path);
          void saveRepoPath(match.path);
        } else if (storedRepo) {
          setRepoDraft(storedRepo);
        }
        setRepoSettled(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRepos({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
        if (untouchedRepo && storedRepo) setRepoDraft(storedRepo);
        setRepoSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hostReady, orcaPath, storedRepo, untouchedRepo]);

  function chooseRepo(path: string) {
    const next = path.trim();
    setRepoDraft(next);
    if (!next || next === savedRepo.current) return;
    savedRepo.current = next;
    void saveRepoPath(next);
  }

  // Bases for a new branch: origin's branches (fetched) and the local ones.
  useEffect(() => {
    if (!needsBranch || !hostReady || !repoSettled || !repoPath) return;
    let cancelled = false;
    setBases({ kind: 'loading' });
    herdrApi
      .listBranches(repoPath)
      .then((res) => {
        if (!cancelled) setBases({ kind: 'ready', bases: res });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBases({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [needsBranch, hostReady, repoSettled, repoPath]);

  /** English description for the branch, written by Claude through the host. */
  async function generateBranch() {
    if (!hostReady || suggest.kind === 'loading' || !task.title.trim()) return;
    setSuggest({ kind: 'loading' });
    try {
      const res = await herdrApi.suggestBranch(task.title, task.descriptionText);
      const suggested = `${proposal.prefix}${res.description}`;
      setSuggest({ kind: 'done', branch: suggested });
      setBranch(suggested);
    } catch (err) {
      setSuggest({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  // What creating the worktree of this branch would do (debounced).
  useEffect(() => {
    if (!needsBranch || !hostReady || !repoSettled || !repoPath || !branchValid) {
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
  }, [needsBranch, hostReady, repoSettled, branchValid, repoPath, trimmedBranch]);

  const branchBlocked =
    info.kind === 'ready' &&
    (info.info.isMain || (target === 'app' && info.info.pathTaken));
  // The base only matters for a new branch.
  const usesBase = !(info.kind === 'ready' && branchExists(info.info));
  const baseBlocked = usesBase && !baseValid;
  const canRun =
    !!task.taskId &&
    !!repoPath &&
    repoSettled &&
    hostReady &&
    launch.kind !== 'running' &&
    (!needsBranch ||
      (branchValid && !branchBlocked && !baseBlocked && suggest.kind !== 'loading'));

  async function run() {
    if (!task.taskId || !canRun) return;
    setLaunch({ kind: 'running' });
    try {
      if (target === 'orca') {
        const result = await herdrApi.launchOrca(
          task.taskId,
          repoPath,
          trimmedBranch,
          effectiveBase,
          orcaPath,
        );
        setLaunch({ kind: 'done-orca', result });
      } else if (target === 'app') {
        const result = await herdrApi.launchApp(
          task.taskId,
          repoPath,
          trimmedBranch,
          effectiveBase,
        );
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

  const done =
    launch.kind === 'done-app' || launch.kind === 'done-tui' || launch.kind === 'done-orca';
  const branchStatus =
    info.kind === 'ready' ? describeBranch(info.info, effectiveBase, target) : null;
  const busy = launch.kind === 'running';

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

      <div className={styles.section}>
        <label className={styles.sectionTitle} htmlFor="okt-herdr-repo">
          Repo
        </label>
        {repos.kind === 'ready' && repos.repos.length > 0 ? (
          <select
            id="okt-herdr-repo"
            className={styles.input}
            value={repos.repos.some((repo) => repo.path === repoPath) ? repoPath : ''}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) chooseRepo(e.target.value);
            }}
          >
            <option value="">Elige un checkout de este equipo</option>
            {repos.repos.map((repo) => (
              <option key={repo.path} value={repo.path}>
                {repo.name} — {repo.path}
              </option>
            ))}
          </select>
        ) : null}
        <input
          id={repos.kind === 'ready' && repos.repos.length > 0 ? undefined : 'okt-herdr-repo'}
          className={styles.input}
          value={repoDraft}
          placeholder="Ruta del checkout principal en este equipo"
          spellCheck={false}
          autoComplete="off"
          disabled={busy}
          onChange={(e) => setRepoDraft(e.target.value)}
          onBlur={() => chooseRepo(repoDraft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void run();
          }}
        />
        {hostReady && (repos.kind === 'loading' || !repoSettled) ? (
          <p className={styles.muted}>
            <span className={styles.spinner} />
            Buscando los repos de Orca en este equipo…
          </p>
        ) : !repoPath ? (
          <p className={styles.fieldWarn}>
            Falta el checkout principal. Elígelo arriba o escribe su ruta: no es la misma en todos
            los equipos.
          </p>
        ) : repos.kind === 'error' ? (
          <p className={styles.fieldWarn}>
            No se han podido listar los repos de Orca ({repos.message}). Escribe la ruta del clon.
          </p>
        ) : (
          <p className={styles.muted}>
            Carpeta del clon en este equipo. Se guarda solo en este navegador.
          </p>
        )}
      </div>

      {needsBranch ? (
        <div className={styles.section}>
          <label className={styles.sectionTitle} htmlFor="okt-herdr-branch">
            Rama
          </label>
          <div className={styles.inputRow}>
            <input
              id="okt-herdr-branch"
              className={styles.input}
              value={branch}
              spellCheck={false}
              autoComplete="off"
              disabled={busy || suggest.kind === 'loading'}
              onChange={(e) => setBranch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void run();
              }}
            />
            <button
              type="button"
              className={styles.button}
              disabled={!hostReady || busy || suggest.kind === 'loading' || !task.title.trim()}
              title="Claude escribe la descripción en inglés a partir del título y la descripción de la tarea"
              onClick={() => void generateBranch()}
            >
              {suggest.kind === 'loading' ? (
                <>
                  <span className={styles.spinner} />
                  Generando…
                </>
              ) : (
                'Generar en inglés'
              )}
            </button>
          </div>
          {!branchValid && trimmedBranch ? (
            <p className={styles.fieldError}>Nombre de rama no válido.</p>
          ) : suggest.kind === 'loading' ? (
            <p className={styles.muted}>Claude está escribiendo la descripción en inglés…</p>
          ) : suggest.kind === 'error' ? (
            <p className={styles.fieldWarn}>
              No se ha podido generar ({suggest.message}). Escribe la descripción en inglés.
            </p>
          ) : (
            <p className={styles.muted}>
              {trimmedBranch === proposal.branch && proposal.source === 'link'
                ? SOURCE_HINT.link
                : suggest.kind === 'done' && trimmedBranch === suggest.branch
                  ? SOURCE_HINT[proposal.source]
                  : trimmedBranch === proposal.branch
                    ? 'Descripción sacada del título: pulsa «Generar en inglés» para que Claude la escriba en inglés.'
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

      {needsBranch ? (
        <div className={styles.section}>
          <label className={styles.sectionTitle} htmlFor="okt-herdr-base">
            Base
          </label>
          <input
            id="okt-herdr-base"
            className={styles.input}
            list="okt-herdr-bases"
            value={base}
            placeholder={defaultBase}
            spellCheck={false}
            autoComplete="off"
            disabled={busy}
            onChange={(e) => setBase(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void run();
            }}
          />
          <datalist id="okt-herdr-bases">
            {bases.kind === 'ready'
              ? bases.bases.branches.map((name) => <option key={name} value={name} />)
              : null}
          </datalist>
          {bases.kind === 'loading' ? (
            <p className={styles.muted}>
              <span className={styles.spinner} />
              Actualizando las ramas de origin…
            </p>
          ) : bases.kind === 'error' ? (
            <p className={styles.fieldWarn}>
              No se han podido listar las ramas ({bases.message}). Escribe la base a mano.
            </p>
          ) : !usesBase ? (
            <p className={styles.muted}>La rama ya existe: se abre tal cual, sin usar la base.</p>
          ) : !baseValid ? (
            <p className={styles.fieldError}>Nombre de rama base no válido.</p>
          ) : !baseKnown ? (
            <p className={styles.fieldWarn}>
              {effectiveBase} no está entre las ramas recientes; al crear la rama se comprueba que
              exista (las remotas van con origin/).
            </p>
          ) : (
            <p className={styles.muted}>
              Rama de la que parte la nueva; vacía, {defaultBase}. Escribe para buscar.
            </p>
          )}
        </div>
      ) : null}

      {target === 'app' ? (
        <p className={styles.explain}>
          Crea el worktree de la rama a partir de <code>{repoPath}</code> en la carpeta de
          worktrees de la app de Herdr y le abre un space: Claude a la izquierda y, a la derecha,
          la copia de ficheros locales y dependencias, <code>yarn install</code> y Metro.
        </p>
      ) : target === 'orca' ? (
        <p className={styles.explain}>
          Abre en Orca el worktree de la rama a partir de <code>{repoPath}</code>. Si Orca ya lo
          tiene, lo muestra; si no, lo crea. El setup lo arranca Orca, no el script de Metro de
          Herdr.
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

      {host.kind === 'missing' || outdatedHost ? (
        <div className={styles.warn}>
          {host.kind === 'missing' ? (
            <>
              <strong>Falta el conector local.</strong> La extensión no puede lanzar programas por
              sí sola: instala el conector una vez desde la carpeta de OpoKanbanTools, cierra el
              navegador por completo y vuelve a abrirlo.
            </>
          ) : (
            <>
              <strong>El conector local está desactualizado</strong>
              {target === 'orca' ? ' para Orca' : ' para la app de Herdr'}: vuelve a instalarlo
              desde la carpeta de OpoKanbanTools.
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

      {host.kind === 'ready' && target === 'orca' && !outdatedHost && !host.orca ? (
        <div className={styles.warn}>
          El conector no encuentra el comando <code>orca</code>. Instala Orca y vuelve a ejecutar
          el instalador.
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
              Space <code>{launch.result.branch}</code> abierto en Herdr ({howText(launch.result)})
              con Claude y el setup en marcha. Cambia a Herdr para seguir.
            </>
          )}
          <div className={styles.mono}>{launch.result.path}</div>
        </div>
      ) : null}

      {launch.kind === 'done-orca' ? (
        <div className={styles.ok}>
          {launch.result.reused ? (
            <>
              El worktree de <code>{launch.result.branch}</code> ya estaba en Orca: se ha mostrado.
            </>
          ) : (
            <>
              Worktree <code>{launch.result.branch}</code> abierto en Orca (
              {howText(launch.result)}). Cambia a Orca para seguir.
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
                : target === 'orca'
                  ? 'Crear worktree y abrir en Orca'
                  : 'Abrir en Herdr TUI con Claude'}
        </button>
      </div>
    </div>
  );
}
