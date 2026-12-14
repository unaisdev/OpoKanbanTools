import type { OktResponse } from '@/src/core/messaging';
import {
  getBoardData,
  getCardColumnIndex,
  getColumnNames,
} from '@/src/inject/boardData';
import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  rescan,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import css from './prStatus.css?inline';
import { parsePrUrl, prKey, type PrRef, type PrStatus } from './types';

const CARD_SELECTOR = '.task[data-taskid]';
const BADGE_SELECTOR = ':scope > .okt-card-badges > .okt-pr';
const REFRESH_MS = 5 * 60_000;
const REQUEST_DELAY_MS = 200;

export type PrStatusOptions = {
  /** Skip the last column (Done): its PRs are usually merged. */
  skipDone: boolean;
  /** Custom field holding the PR link (any field with a PR URL as fallback). */
  fieldName: string;
};

type LinkedPr = PrRef & { url: string };

const PR_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1.5 3.25a2.25 2.25 0 1 1 3 2.12v5.26a2.25 2.25 0 1 1-1.5 0V5.37a2.25 2.25 0 0 1-1.5-2.12Zm5.68-.53L9.06.84a.25.25 0 0 1 .44.18V2.5h1.25A2.25 2.25 0 0 1 13 4.75v5.88a2.25 2.25 0 1 1-1.5 0V4.75a.75.75 0 0 0-.75-.75H9.5v1.48a.25.25 0 0 1-.44.17L7.18 3.78a.75.75 0 0 1 0-1.06ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z"/></svg>`;
const MERGED_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5.45 5.15A2.25 2.25 0 1 0 4.5 5.37v5.26a2.25 2.25 0 1 0 1.5 0V8.25a4.5 4.5 0 0 0 3.75 2.03h.37a2.25 2.25 0 1 0 0-1.5h-.37A3 3 0 0 1 6.75 5.8l-1.3-.65ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25-3.25a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z"/></svg>`;

const STATE_LABEL: Record<string, string> = {
  open: 'Abierta',
  draft: 'Borrador',
  merged: 'Mergeada',
  closed: 'Cerrada',
  unknown: 'Estado desconocido',
  loading: 'Cargando estado…',
};

const CHECKS_LABEL: Record<string, string> = {
  SUCCESS: 'checks OK',
  FAILURE: 'checks fallidos',
  ERROR: 'checks con error',
  PENDING: 'checks en curso',
  EXPECTED: 'checks pendientes',
};

const REVIEW_LABEL: Record<string, string> = {
  APPROVED: 'aprobada',
  CHANGES_REQUESTED: 'cambios solicitados',
  REVIEW_REQUIRED: 'pendiente de review',
};

function checksKind(checks: string | null): string | null {
  if (!checks) return null;
  if (checks === 'SUCCESS') return 'ok';
  if (checks === 'FAILURE' || checks === 'ERROR') return 'fail';
  return 'pending';
}

async function requestStatuses(prs: PrRef[]): Promise<Record<string, PrStatus>> {
  const response = (await browser.runtime.sendMessage({
    type: 'PR_STATUS',
    action: 'status',
    payload: { prs },
  })) as OktResponse | undefined;
  if (!response?.ok) {
    throw new Error(
      response && 'error' in response ? response.error : 'Sin respuesta de la extensión',
    );
  }
  return ('data' in response ? response.data : {}) as Record<string, PrStatus>;
}

/**
 * Shows the GitHub PR linked to each task (custom field "Link PR") as a badge
 * on its card: open / draft / merged / closed, checks and review state.
 * Clicking the badge opens the PR. Statuses are fetched in the background in
 * batches and refreshed every few minutes while the tab is visible.
 */
export function mountPrStatus(options: PrStatusOptions): () => void {
  const removeStyle = mountStyle('pr-status-style', css);
  const statuses = new Map<string, { at: number; status: PrStatus }>();
  const queued = new Map<string, PrRef>();
  const inFlight = new Set<string>();
  let globalError: string | null = null;
  let requestTimer: number | undefined;
  let disposed = false;

  const fieldName = options.fieldName.trim().toLowerCase();
  const linkedPrs = new Map<string, LinkedPr>();
  for (const task of getBoardData()?.tasks.values() ?? []) {
    const entries = Object.entries(task.customFields);
    const preferred = entries.find(([name]) => name.toLowerCase() === fieldName);
    const ordered = preferred ? [preferred, ...entries] : entries;
    for (const [, value] of ordered) {
      const pr = parsePrUrl(value);
      if (pr) {
        linkedPrs.set(task.id, pr);
        break;
      }
    }
  }

  const flushRequests = async (): Promise<void> => {
    requestTimer = undefined;
    if (disposed || !queued.size) return;
    const batch = [...queued.values()];
    queued.clear();
    batch.forEach((pr) => inFlight.add(prKey(pr)));
    try {
      const result = await requestStatuses(batch);
      globalError = null;
      const now = Date.now();
      for (const [key, status] of Object.entries(result)) {
        statuses.set(key, { at: now, status });
      }
    } catch (err) {
      globalError = err instanceof Error ? err.message : String(err);
      // Remember the failure so we do not retry until the next refresh.
      const now = Date.now();
      for (const pr of batch) {
        statuses.set(prKey(pr), { at: now, status: { error: globalError } });
      }
    } finally {
      batch.forEach((pr) => inFlight.delete(prKey(pr)));
    }
    if (!disposed) rescan(onCards);
  };

  const enqueue = (pr: PrRef): void => {
    const key = prKey(pr);
    if (inFlight.has(key) || queued.has(key)) return;
    queued.set(key, { owner: pr.owner, repo: pr.repo, number: pr.number });
    if (requestTimer === undefined) {
      requestTimer = window.setTimeout(() => void flushRequests(), REQUEST_DELAY_MS);
    }
  };

  const decorate = (card: HTMLElement, lastColumn: number): void => {
    const taskId = card.dataset.taskid ?? '';
    const pr = linkedPrs.get(taskId);
    let badge = card.querySelector<HTMLAnchorElement>(BADGE_SELECTOR);

    if (!pr || (options.skipDone && getCardColumnIndex(card) === lastColumn)) {
      removeCardBadge(badge);
      return;
    }

    const key = prKey(pr);
    const entry = statuses.get(key);
    if (!entry || Date.now() - entry.at > REFRESH_MS) enqueue(pr);

    const status = entry?.status;
    let state = 'loading';
    let checks: string | null = null;
    let review: string | null = null;
    let detail = '';
    if (status && 'error' in status) {
      state = 'unknown';
      detail = status.error;
    } else if (status) {
      state =
        status.state === 'MERGED'
          ? 'merged'
          : status.state === 'CLOSED'
            ? 'closed'
            : status.draft
              ? 'draft'
              : 'open';
      checks = status.state === 'OPEN' ? checksKind(status.checks) : null;
      review = status.state === 'OPEN' ? status.review : null;
      detail = [
        status.state === 'OPEN' && status.checks ? CHECKS_LABEL[status.checks] : null,
        review ? REVIEW_LABEL[review] : null,
      ]
        .filter(Boolean)
        .join(' · ');
      detail = [detail, status.title ? `«${status.title}»` : '']
        .filter(Boolean)
        .join(' — ');
    }

    const title = `PR #${pr.number} (${pr.repo}) · ${STATE_LABEL[state]}${detail ? ` · ${detail}` : ''}\nClic para abrir en GitHub`;
    const viewKey = [pr.url, state, checks, review].join('|');

    if (!badge) {
      badge = document.createElement('a');
      badge.className = 'okt-pr';
      badge.setAttribute('data-okt', 'pr-status');
      badge.target = '_blank';
      badge.rel = 'noopener noreferrer';
      swallowCardEvents(badge);
      cardBadgeRow(card).appendChild(badge);
    }
    if (badge.dataset.view !== viewKey) {
      badge.dataset.view = viewKey;
      badge.dataset.state = state;
      badge.href = pr.url;
      const reviewMark =
        review === 'APPROVED'
          ? '<span class="okt-pr__review" data-review="approved">✓</span>'
          : review === 'CHANGES_REQUESTED'
            ? '<span class="okt-pr__review" data-review="changes">±</span>'
            : '';
      const checksDot = checks
        ? `<span class="okt-pr__checks" data-checks="${checks}"></span>`
        : '';
      badge.innerHTML = `${state === 'merged' ? MERGED_ICON : PR_ICON}<span>#${pr.number}</span>${reviewMark}${checksDot}`;
    }
    if (badge.title !== title) {
      badge.title = title;
      badge.setAttribute('aria-label', title.replace('\n', '. '));
    }
  };

  function onCards(cards: HTMLElement[]): void {
    const lastColumn = getColumnNames().length - 1;
    for (const card of cards) decorate(card, lastColumn);
  }

  const unwatch = watchElements(CARD_SELECTOR, onCards);
  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') rescan(onCards);
  }, REFRESH_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') rescan(onCards);
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearTimeout(requestTimer);
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisible);
    unwatch();
    removeStyle();
    document.querySelectorAll('.okt-pr').forEach(removeCardBadge);
  };
}
