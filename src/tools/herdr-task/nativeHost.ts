/**
 * Background side of "Abrir en Herdr": talks to the local native messaging
 * host (`native-host/okt_herdr_host.py`, installed with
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

export type HostPing = { version: number; herdr: string | null };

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
    case 'herdrTask': {
      const taskId = String(payload.taskId ?? '');
      if (!/^[A-Za-z0-9]{4,64}$/.test(taskId)) throw new Error('ID de tarea no válido.');
      return send({
        action: 'herdr-task',
        taskId,
        repoPath: String(payload.repoPath ?? ''),
      }) as Promise<HerdrLaunchResult>;
    }
    default:
      throw new Error(`Acción desconocida: ${action}`);
  }
}
