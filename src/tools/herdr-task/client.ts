import type { HerdrLaunchResult, HostPing } from './nativeHost';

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
  launch: (taskId: string, repoPath: string) =>
    call<HerdrLaunchResult>('herdrTask', { taskId, repoPath }),
};
