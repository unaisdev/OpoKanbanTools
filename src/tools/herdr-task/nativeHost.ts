/**
 * Background side of "Abrir en Herdr": talks to the local native messaging
 * host (Herdr app: `branchInfo`, `appTask`; Herdr TUI: `herdrTask`) (`native-host/okt_herdr_host.py`, installed with
 * `native-host/install.sh <extension-id>`).
 */

export const NATIVE_HOST = 'com.opokanbantools.herdr';

export type HerdrLaunchResult = {
  workspace: string | null;
  tab: string | null;
  pane: string;
  agent: string;
  url: string;
};

/** Result of `app-task`: the worktree and its space in the Herdr app. */
export type HerdrAppResult = {
  space: string | null;
  path: string;
  branch: string;
  /** existing worktree | local branch | remote branch | new from origin/main */
  how: 'existing' | 'local' | 'remote' | 'new';
  /** An open space of that worktree was shown instead of a new one. */
  reused: boolean;
  url: string;
};

export type BranchInfo = {
  branch: string;
  /** Existing worktree of the branch, or where the new one would be created. */
  path: string;
  worktree: boolean;
  /** The branch is checked out in the main checkout itself. */
  isMain: boolean;
  local: boolean;
  /** null: not checked (local/worktree) or the remote could not be reached. */
  remote: boolean | null;
  /** Something else already occupies `path`. */
  pathTaken: boolean;
};

export type HostPing = {
  version: number;
  herdr: string | null;
  /** Herdr desktop app CLI; missing on hosts older than version 2 (3: English branch names). */
  herdrApp?: string | null;
};

/** Mirrors the host's check; git check-ref-format runs there too. */
export function isValidBranch(branch: string): boolean {
  return (
    /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(branch) &&
    !branch.includes('..') &&
    !branch.includes('//') &&
    !branch.includes('/.') &&
    !/(\/|\.|\.lock)$/.test(branch)
  );
}

function taskIdOf(payload: Record<string, unknown>): string {
  const taskId = String(payload.taskId ?? '');
  if (!/^[A-Za-z0-9]{4,64}$/.test(taskId)) throw new Error('ID de tarea no válido.');
  return taskId;
}

function branchOf(payload: Record<string, unknown>): string {
  const branch = String(payload.branch ?? '').trim();
  if (!isValidBranch(branch)) throw new Error('Nombre de rama no válido.');
  return branch;
}

type HostReply = { ok: true; data: unknown } | { ok: false; error: string };

export class NativeHostMissingError extends Error {}

function friendly(message: string): Error {
  if (/native messaging host not found|not found|forbidden/i.test(message)) {
    return new NativeHostMissingError(
      'El conector local no está instalado (o no autoriza esta extensión).',
    );
  }
  if (/exited|disconnected/i.test(message)) {
    return new Error(`El conector local se cerró con un error: ${message}`);
  }
  return new Error(message);
}

async function send(message: Record<string, unknown>): Promise<unknown> {
  let reply: HostReply;
  try {
    reply = (await browser.runtime.sendNativeMessage(NATIVE_HOST, message)) as HostReply;
  } catch (err) {
    throw friendly(err instanceof Error ? err.message : String(err));
  }
  if (!reply || typeof reply !== 'object') throw new Error('Respuesta vacía del conector local.');
  if (!reply.ok) throw new Error(reply.error || 'Error del conector local.');
  return reply.data;
}

export async function handleNativeAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  switch (action) {
    case 'ping':
      try {
        return { installed: true, ...((await send({ action: 'ping' })) as HostPing) };
      } catch (err) {
        if (err instanceof NativeHostMissingError) return { installed: false };
        throw err;
      }
    case 'herdrTask':
      return send({
        action: 'herdr-task',
        taskId: taskIdOf(payload),
        repoPath: String(payload.repoPath ?? ''),
      }) as Promise<HerdrLaunchResult>;
    case 'suggestBranch':
      return send({
        action: 'suggest-branch',
        title: String(payload.title ?? '').slice(0, 300),
        description: String(payload.description ?? '').slice(0, 600),
      }) as Promise<{ description: string }>;
    case 'branchInfo':
      return send({
        action: 'branch-info',
        repoPath: String(payload.repoPath ?? ''),
        branch: branchOf(payload),
      }) as Promise<BranchInfo>;
    case 'appTask':
      return send({
        action: 'app-task',
        taskId: taskIdOf(payload),
        repoPath: String(payload.repoPath ?? ''),
        branch: branchOf(payload),
      }) as Promise<HerdrAppResult>;
    default:
      throw new Error(`Acción desconocida: ${action}`);
  }
}
