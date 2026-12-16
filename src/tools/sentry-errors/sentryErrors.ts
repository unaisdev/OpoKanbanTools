import { getBoardData, getCardColumnIndex, getColumnNames } from '@/src/inject/boardData';
import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  rescan,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import { parseSentryIssues, scrapeTaskContext } from '@/src/inject/taskParser';
import { sentryApi } from '../sentry-resolve/client';
import type { SentryIssueDetails } from '../sentry-resolve/types';
import { isPollingTab, onPollingTab } from '@/src/inject/pollingTab';
import css from './sentryErrors.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const BADGE_SELECTOR = ':scope > .okt-card-badges > .okt-sentry';
const REFRESH_MS = 10 * 60_000;
const PARALLEL = 3;
const MAX_ISSUES = 8;
const DAY_MS = 86_400_000;

export type SentryErrorsOptions = {
  /** Lowercase column names whose cards get no badge. */
  excludeColumns: Set<string>;
};

type IssueRef = NonNullable<ReturnType<typeof parseSentryIssues>[number]>;
type Entry = { at: number; issue?: SentryIssueDetails; error?: string };
type State = 'active' | 'open' | 'resolved' | 'ignored' | 'loading' | 'error';

const BUG_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4.5a2.5 2.5 0 0 1 5 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><rect x="4.25" y="5" width="7.5" height="8.5" rx="3.75" fill="currentColor"/><path d="M2 8h2.25M11.75 8H14M2.75 4.75l1.75 1M13.25 4.75l-1.75 1M2.75 12.25l1.75-1M13.25 12.25l-1.75-1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;
const USER_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.25" r="2.75" fill="currentColor"/><path d="M2.75 14a5.25 5.25 0 0 1 10.5 0Z" fill="currentColor"/></svg>`;

const keyOf = (ref: IssueRef) => `${ref.org}/${ref.issueId}`;

/** 950 → `950`, 1234 → `1,2k`, 45678 → `46k`, 1234567 → `1,2M`. */
function compact(value: number): string {
  if (value < 1000) return String(value);
  const [n, unit] = value < 1e6 ? [value / 1e3, 'k'] : [value / 1e6, 'M'];
  return `${n < 10 ? n.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(n)}${unit}`;
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `hace ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

function stateOf(issue: SentryIssueDetails): State {
  const status = issue.status.toLowerCase();
  if (status.startsWith('resolved')) return 'resolved';
  if (status === 'ignored' || status === 'archived' || status === 'muted') return 'ignored';
  const last = issue.lastSeen ? Date.parse(issue.lastSeen) : NaN;
  return Number.isFinite(last) && Date.now() - last < DAY_MS ? 'active' : 'open';
}

const STATE_TEXT: Record<State, string> = {
  active: 'sin resolver, con eventos en las últimas 24 h',
  open: 'sin resolver',
  resolved: 'resuelta',
  ignored: 'ignorada',
  loading: 'cargando…',
  error: 'sin datos',
};

/** The worst state among a task's issues decides the badge color. */
const STATE_ORDER: State[] = ['active', 'open', 'error', 'loading', 'ignored', 'resolved'];

/**
 * Badge on cards linking Sentry issues (in the description or a custom
 * field): events and users affected, colored by status. Data comes from the
 * Sentry API through the service worker with the global Sentry token.
 */
export function mountSentryErrors(options: SentryErrorsOptions): () => void {
  const removeStyle = mountStyle('sentry-errors-style', css);
  const cache = new Map<string, Entry>();
  const queue = new Map<string, IssueRef>();
  let running = 0;
  let disposed = false;

  /** Issues per task: page snapshot, updated when a task is opened. */
  const linked = new Map<string, IssueRef[]>();
  for (const task of getBoardData()?.tasks.values() ?? []) {
    const text = [task.description, ...Object.values(task.customFields)].join('\n');
    const issues = parseSentryIssues(text).slice(0, MAX_ISSUES);
    if (issues.length) linked.set(task.id, issues);
  }

  const pump = (): void => {
    while (!disposed && running < PARALLEL && queue.size) {
      const [key, ref] = queue.entries().next().value as [string, IssueRef];
      queue.delete(key);
      running++;
      sentryApi
        .getIssue({ apiBase: ref.apiBase, org: ref.org, issueId: ref.issueId })
        .then((issue) => cache.set(key, { at: Date.now(), issue }))
        .catch((err: unknown) =>
          cache.set(key, {
            at: Date.now(),
            error: err instanceof Error ? err.message : String(err),
          }),
        )
        .finally(() => {
          running--;
          if (disposed) return;
          rescan(onCards);
          pump();
        });
    }
  };

  const want = (ref: IssueRef): Entry | undefined => {
    const key = keyOf(ref);
    const entry = cache.get(key);
    // A refresh is the polling tab's job; a first load is every tab's.
    const stale = !entry || (Date.now() - entry.at > REFRESH_MS && isPollingTab());
    if (stale && !queue.has(key)) {
      queue.set(key, ref);
      pump();
    }
    return entry;
  };

  const decorate = (card: HTMLElement, columns: string[]): void => {
    const id = card.dataset.taskid ?? '';
    const refs = linked.get(id);
    let badge = card.querySelector<HTMLAnchorElement>(BADGE_SELECTOR);
    const column = (columns[getCardColumnIndex(card)] ?? '').trim().toLowerCase();
    if (!refs?.length || options.excludeColumns.has(column)) {
      removeCardBadge(badge);
      return;
    }

    let events = 0;
    let users = 0;
    let known = 0;
    let worst: State = 'resolved';
    const lines: string[] = [];
    for (const ref of refs) {
      const entry = want(ref);
      const issue = entry?.issue;
      const state: State = issue ? stateOf(issue) : entry?.error ? 'error' : 'loading';
      if (STATE_ORDER.indexOf(state) < STATE_ORDER.indexOf(worst)) worst = state;
      if (issue) {
        known++;
        events += Number(issue.count ?? 0) || 0;
        users += issue.userCount ?? 0;
        lines.push(
          `${issue.shortId} · ${STATE_TEXT[state]} · ${Number(issue.count ?? 0).toLocaleString('es-ES')} eventos, ${(issue.userCount ?? 0).toLocaleString('es-ES')} usuarios · último ${ago(issue.lastSeen)}\n  ${issue.title}`,
        );
      } else {
        lines.push(`${ref.issueId} · ${entry?.error ?? STATE_TEXT[state]}`);
      }
    }

    const head =
      refs.length > 1 ? `${refs.length} incidencias de Sentry` : 'Incidencia de Sentry';
    const title = `${head}\n${lines.join('\n')}\nClic para abrir en Sentry`;
    const view = [worst, known, events, users, refs.length].join('|');

    if (!badge) {
      badge = document.createElement('a');
      badge.className = 'okt-sentry';
      badge.setAttribute('data-okt', 'sentry-errors');
      badge.target = '_blank';
      badge.rel = 'noopener noreferrer';
      swallowCardEvents(badge);
      cardBadgeRow(card).appendChild(badge);
    }
    const first = refs[0]!;
    const firstIssue = cache.get(keyOf(first))?.issue;
    badge.href = firstIssue?.permalink || first.url;
    if (badge.dataset.view !== view) {
      badge.dataset.view = view;
      badge.dataset.state = worst;
      badge.innerHTML = BUG_ICON;
      if (known) {
        const ev = document.createElement('span');
        ev.textContent = compact(events);
        const us = document.createElement('span');
        us.className = 'okt-sentry__users';
        us.innerHTML = USER_ICON;
        us.append(compact(users));
        badge.append(ev, us);
      } else {
        const text = document.createElement('span');
        text.textContent = worst === 'loading' ? '…' : 'Sentry';
        badge.append(text);
      }
      if (refs.length > 1) {
        const many = document.createElement('span');
        many.className = 'okt-sentry__many';
        many.textContent = `×${refs.length}`;
        badge.append(many);
      }
    }
    if (badge.title !== title) {
      badge.title = title;
      badge.setAttribute('aria-label', `${head}: ${STATE_TEXT[worst]}`);
    }
  };

  function onCards(cards: HTMLElement[]): void {
    const columns = getColumnNames();
    for (const card of cards) decorate(card, columns);
  }

  // Descriptions edited after page load: re-read the opened task's links.
  const onDetails = (list: HTMLElement[]): void => {
    for (const details of list) {
      const context = scrapeTaskContext(details);
      if (!context.taskId) continue;
      const text = details.querySelector('.taskDetails-description')?.textContent ?? '';
      const field = Array.from(details.querySelectorAll('.taskDetails-customField, [class*="customField"]'))
        .map((el) => el.textContent ?? '')
        .join('\n');
      const html = details.querySelector('.taskDetails-description')?.innerHTML ?? '';
      const issues = parseSentryIssues(`${text}\n${html}\n${field}`).slice(0, MAX_ISSUES);
      const before = (linked.get(context.taskId) ?? []).map(keyOf).join(',');
      if (issues.map(keyOf).join(',') === before) continue;
      if (issues.length) linked.set(context.taskId, issues);
      else if (details.querySelector('.taskDetails-descriptionSection')) {
        linked.delete(context.taskId);
      } else continue;
      document
        .querySelectorAll<HTMLElement>(`${CARD_SELECTOR}[data-taskid="${context.taskId}"]`)
        .forEach((card) => decorate(card, getColumnNames()));
    }
  };

  const unwatchCards = watchElements(CARD_SELECTOR, onCards);
  const unwatchDetails = watchElements('.taskDetails', onDetails);
  const onVisible = () => {
    if (document.visibilityState === 'visible') rescan(onCards);
  };
  const interval = window.setInterval(onVisible, REFRESH_MS);
  document.addEventListener('visibilitychange', onVisible);
  const offPolling = onPollingTab(() => rescan(onCards));

  return () => {
    disposed = true;
    offPolling();
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisible);
    unwatchCards();
    unwatchDetails();
    removeStyle();
    document.querySelectorAll('.okt-sentry').forEach(removeCardBadge);
  };
}
