import { useEffect, useState } from 'react';
import type { ToolModalProps } from '@/src/core/types';
import { herdrApi } from './client';
import type { HerdrLaunchResult } from './nativeHost';
import styles from './HerdrTaskModal.module.css';

export const DEFAULT_REPO = '~/Workspace/react-web-app';

type HostState =
  | { kind: 'checking' }
  | { kind: 'missing' }
  | { kind: 'ready'; herdr: string | null }
  | { kind: 'error'; message: string };

type LaunchState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; result: HerdrLaunchResult }
  | { kind: 'error'; message: string };

export function HerdrTaskModal({ task, config, onClose }: ToolModalProps) {
  const repoPath =
    typeof config.repoPath === 'string' && config.repoPath.trim()
      ? config.repoPath.trim()
      : DEFAULT_REPO;
  const [host, setHost] = useState<HostState>({ kind: 'checking' });
  const [launch, setLaunch] = useState<LaunchState>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);

  const extensionId = browser.runtime.id;
  const installCommand = `./native-host/install.sh ${extensionId}`;
  const taskUrl = task.taskId ? `https://kanbanflow.com/t/${task.taskId}` : null;

  useEffect(() => {
    let cancelled = false;
    herdrApi
      .ping()
      .then((res) => {
        if (cancelled) return;
        setHost(res.installed ? { kind: 'ready', herdr: res.herdr } : { kind: 'missing' });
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

  async function run() {
    if (!task.taskId || launch.kind === 'running') return;
    setLaunch({ kind: 'running' });
    try {
      const result = await herdrApi.launch(task.taskId, repoPath);
      setLaunch({ kind: 'done', result });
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

      <p className={styles.explain}>
        Abre una pestaña nueva en el workspace de Herdr de <code>{repoPath}</code>, arranca
        Claude y le pide <code>/herdr-task {taskUrl ?? '<tarea>'}</code>. Claude te preguntará
        el nombre de la rama y lo que necesite en esa pestaña.
      </p>

      {host.kind === 'checking' ? (
        <p className={styles.muted}>
          <span className={styles.spinner} />
          Comprobando el conector local…
        </p>
      ) : null}

      {host.kind === 'error' ? <div className={styles.error}>{host.message}</div> : null}

      {host.kind === 'missing' ? (
        <div className={styles.warn}>
          <strong>Falta el conector local.</strong> La extensión no puede lanzar programas por sí
          sola: instala el conector una vez desde la carpeta de OpoKanbanTools y recarga la
          extensión.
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

      {host.kind === 'ready' && !host.herdr ? (
        <div className={styles.warn}>
          El conector no encuentra el comando <code>herdr</code>. Vuelve a ejecutar el instalador
          con Herdr instalado.
        </div>
      ) : null}

      {launch.kind === 'error' ? <div className={styles.error}>{launch.message}</div> : null}

      {launch.kind === 'done' ? (
        <div className={styles.ok}>
          Claude se está abriendo en Herdr (agente <code>{launch.result.agent}</code>, panel{' '}
          <code>{launch.result.pane}</code>). Cambia a Herdr para seguir.
        </div>
      ) : null}

      <div className={styles.footer}>
        <button type="button" className={styles.button} onClick={onClose}>
          {launch.kind === 'done' ? 'Cerrar' : 'Cancelar'}
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          disabled={!task.taskId || host.kind !== 'ready' || launch.kind === 'running'}
          onClick={() => void run()}
        >
          {launch.kind === 'running'
            ? 'Abriendo…'
            : launch.kind === 'done'
              ? 'Abrir otra vez'
              : 'Abrir en Herdr con Claude'}
        </button>
      </div>
    </div>
  );
}
