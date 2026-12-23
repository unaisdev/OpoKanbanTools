import { sendMessage } from '@/src/core/messaging';
import type {
  BaseBranches,
  BranchInfo,
  HerdrAppResult,
  HerdrLaunchResult,
  HostPing,
  RepoList,
} from './nativeHost';

export const ABRIR_TOOL_ID = 'abrir';

/** Remember this machine's checkout. Settings are per browser, not shared. */
export function saveRepoPath(repoPath: string): Promise<unknown> {
  return sendMessage({
    type: 'SET_TOOL_CONFIG',
    toolId: ABRIR_TOOL_ID,
    config: { repoPath },
  });
}

type Response = { ok: true; data: unknown } | { ok: false; error: string };

async function call<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = (await browser.runtime.sendMessage({
    type: 'NATIVE',
    action,
    payload,
  })) as Response;
  if (!response?.ok) throw new Error(response?.error || 'Error desconocido');
  return response.data as T;
}

export const herdrApi = {
  ping: () => call<({ installed: true } & HostPing) | { installed: false }>('ping'),
  /** Herdr TUI: Claude + /herdr-task in the main checkout's workspace. */
  launch: (taskId: string, repoPath: string) =>
    call<HerdrLaunchResult>('herdrTask', { taskId, repoPath }),
  /** English kebab-case description for the branch, written by `claude -p`. */
  suggestBranch: (title: string, description: string) =>
    call<{ description: string }>('suggestBranch', { title, description }),
  /** Bases for a new branch (fetches origin first). */
  /** Checkouts Orca has on this machine. Empty when orca is not installed. */
  listRepos: (orcaPath = '') => call<RepoList>('listRepos', { orcaPath }),
  listBranches: (repoPath: string) => call<BaseBranches>('listBranches', { repoPath }),
  branchInfo: (repoPath: string, branch: string) =>
    call<BranchInfo>('branchInfo', { repoPath, branch }),
  /** Herdr app: worktree of `branch` (new ones from `base`) + space with Claude and setup/Metro. */
  launchApp: (taskId: string, repoPath: string, branch: string, base: string) =>
    call<HerdrAppResult>('appTask', { taskId, repoPath, branch, base }),
  /** Orca: activate the worktree of `branch`, or create it from `base`. */
  launchOrca: (taskId: string, repoPath: string, branch: string, base: string, orcaPath = '') =>
    call<HerdrAppResult>('orcaTask', { taskId, repoPath, branch, base, orcaPath }),
};
