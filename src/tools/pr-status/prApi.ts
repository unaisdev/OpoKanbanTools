/**
 * Background side of "Estado de PR": batched PR status lookups with GitHub
 * GraphQL (one request for up to BATCH PRs) and a short in-memory cache.
 */
import { getSecret } from '@/src/core/storage';
import { GitHubError } from '@/src/tools/ci-build/githubApi';
import { prKey, type PrRef, type PrStatus } from './types';

const ENDPOINT = 'https://api.github.com/graphql';
const BATCH = 25;
const TTL_MS = 4 * 60_000;
const NAME_RE = /^[\w.-]+$/;

const cache = new Map<string, { at: number; status: PrStatus }>();

type GqlPull = {
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  isDraft: boolean;
  title: string;
  reviewDecision: string | null;
  baseRefName?: string | null;
  headRefName?: string | null;
  commits?: {
    nodes?: Array<{
      commit?: { statusCheckRollup?: { state?: string } | null };
    } | null>;
  };
} | null;

type GqlResponse = {
  data?: Record<string, { pullRequest?: GqlPull } | null> | null;
  errors?: Array<{ type?: string; message?: string; path?: string[] }>;
  message?: string;
};

const FRAGMENT = `fragment okt on PullRequest {
  state isDraft title reviewDecision baseRefName headRefName
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}`;

function friendlyError(type: string | undefined, message: string): string {
  if (type === 'FORBIDDEN' || /not accessible/i.test(message)) {
    return 'El token de GitHub no puede leer esta PR: añade el permiso «Pull requests: Read» y acceso al repo.';
  }
  if (type === 'NOT_FOUND') return 'PR no encontrada o repo sin acceso con el token.';
  return message || 'Error de GitHub';
}

async function fetchBatch(token: string, prs: PrRef[]): Promise<void> {
  const parts = prs.map(
    (pr, i) =>
      `p${i}: repository(owner: ${JSON.stringify(pr.owner)}, name: ${JSON.stringify(pr.repo)}) { pullRequest(number: ${pr.number}) { ...okt } }`,
  );
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: `query {\n${parts.join('\n')}\n}\n${FRAGMENT}` }),
  });

  let json: GqlResponse = {};
  try {
    json = (await res.json()) as GqlResponse;
  } catch {
    // handled below
  }
  if (!res.ok) {
    const msg =
      res.status === 401
        ? 'Token de GitHub inválido o caducado.'
        : res.status === 403
          ? 'El token de GitHub no tiene permiso (Pull requests: Read).'
          : `GitHub ${res.status}: ${json.message ?? res.statusText}`;
    throw new GitHubError(res.status, msg);
  }

  const errorsByAlias = new Map<string, string>();
  for (const err of json.errors ?? []) {
    const alias = err.path?.[0];
    if (alias && !errorsByAlias.has(alias)) {
      errorsByAlias.set(alias, friendlyError(err.type, err.message ?? ''));
    }
  }

  const now = Date.now();
  prs.forEach((pr, i) => {
    const alias = `p${i}`;
    const pull = json.data?.[alias]?.pullRequest;
    const status: PrStatus = pull
      ? {
          state: pull.state,
          draft: pull.isDraft,
          title: pull.title,
          review: pull.reviewDecision ?? null,
          checks:
            pull.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null,
          base: pull.baseRefName ?? null,
          head: pull.headRefName ?? null,
        }
      : { error: errorsByAlias.get(alias) ?? 'PR no encontrada.' };
    cache.set(prKey(pr), { at: now, status });
  });
}

/** `status` → Record<prKey, PrStatus> for the requested PRs. */
export async function handlePrStatusAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<Record<string, PrStatus>> {
  if (action !== 'status') throw new Error(`Acción desconocida: ${action}`);

  const prs = (Array.isArray(payload.prs) ? payload.prs : []).filter(
    (pr): pr is PrRef =>
      Boolean(pr) &&
      typeof pr === 'object' &&
      NAME_RE.test(String((pr as PrRef).owner)) &&
      NAME_RE.test(String((pr as PrRef).repo)) &&
      Number.isInteger((pr as PrRef).number) &&
      (pr as PrRef).number > 0,
  );

  const now = Date.now();
  const unique = new Map<string, PrRef>();
  for (const pr of prs) unique.set(prKey(pr), pr);
  const stale = [...unique.entries()]
    .filter(([key]) => {
      const hit = cache.get(key);
      return !hit || now - hit.at > TTL_MS;
    })
    .map(([, pr]) => pr);

  if (stale.length) {
    const token = await getSecret('github');
    if (!token) {
      throw new GitHubError(
        0,
        'Falta el token de GitHub. Configúralo en las opciones de la extensión.',
      );
    }
    for (let i = 0; i < stale.length; i += BATCH) {
      await fetchBatch(token, stale.slice(i, i + BATCH));
    }
  }

  const result: Record<string, PrStatus> = {};
  for (const key of unique.keys()) {
    const hit = cache.get(key);
    if (hit) result[key] = hit.status;
  }
  return result;
}
