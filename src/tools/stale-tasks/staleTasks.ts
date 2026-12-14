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
  watchElements,
} from '@/src/inject/domWatcher';
import css from './staleTasks.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const BADGE_SELECTOR = ':scope > .okt-card-badges > .okt-stale';
const DAY_MS = 86_400_000;
const RESCAN_MS = 30 * 60_000;

export type StaleTasksOptions = {
  warnDays: number;
  alertDays: number;
  /** Lowercase column names to check; empty = all but first and last. */
  columns: string[];
  businessDays: boolean;
};

const CLOCK_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.75V8l2.25 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Days elapsed from `from` to `to` (calendar dates; weekdays only if asked). */
export function daysBetween(from: number, to: number, business: boolean): number {
  const start = startOfDay(from);
  const end = startOfDay(to);
  if (end <= start) return 0;
  if (!business) return Math.round((end - start) / DAY_MS);
  let days = 0;
  // Cap the walk: anything this old is stale anyway.
  for (let t = start + DAY_MS, i = 0; t <= end && i < 400; t += DAY_MS, i++) {
    const wd = new Date(t).getDay();
    if (wd !== 0 && wd !== 6) days++;
  }
  return days;
}

/** "Added to column: Yesterday" / "… 1 December 2026" → ms, or null. */
export function parseAddedToColumn(text: string): number | null {
  const value = text.split(':').slice(1).join(':').trim() || text.trim();
  const today = startOfDay(Date.now());
  if (/^today|^hoy/i.test(value)) return today;
  if (/^yesterday|^ayer/i.test(value)) return today - DAY_MS;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Marks cards that have been sitting in the same column for too long.
 *
 * Column age comes from the board bootstrap data (`columnAddTimestamp`), the
 * card's own "Added to column" line when shown, or — for cards moved after the
 * page loaded — the moment we first saw them in their new column.
 */
export function mountStaleTasks(options: StaleTasksOptions): () => void {
  const removeStyle = mountStyle('stale-tasks-style', css);
  const firstSeen = new Map<string, number>();

  const isWatchedColumn = (index: number, names: string[]): boolean => {
    if (index < 0) return false;
    if (options.columns.length) {
      return options.columns.includes((names[index] ?? '').toLowerCase());
    }
    return index > 0 && index < names.length - 1;
  };

  /** Column each card was last seen in, to detect moves after page load. */
  const lastIndex = new Map<string, number>();
  const moved = new Set<string>();

  const columnStart = (
    card: HTMLElement,
    taskId: string,
    index: number,
  ): number => {
    const key = `${taskId}@${index}`;
    const prev = lastIndex.get(taskId);
    if (prev !== undefined && prev !== index) {
      moved.add(taskId);
      firstSeen.set(key, Date.now());
    }
    lastIndex.set(taskId, index);

    // 1. KanbanFlow's own "Added to column" line (live, when the column shows it).
    const added = card.querySelector('.task-addedToColumn');
    const fromDom = added ? parseAddedToColumn(added.textContent ?? '') : null;
    if (fromDom) return fromDom;

    // 2. Page-load snapshot, if the card has not moved since.
    const data = getBoardData();
    const task = data?.tasks.get(taskId);
    if (
      !moved.has(taskId) &&
      task?.columnAddedAt &&
      task.columnId === data?.columns[index]?.id
    ) {
      return task.columnAddedAt;
    }

    // 3. Moved / created after load: since we first saw it here.
    let seen = firstSeen.get(key);
    if (!seen) {
      seen = Date.now();
      firstSeen.set(key, seen);
    }
    return seen;
  };

  const decorate = (card: HTMLElement, names: string[]): void => {
    const taskId = card.dataset.taskid;
    const index = getCardColumnIndex(card);
    let badge = card.querySelector<HTMLElement>(BADGE_SELECTOR);

    const clear = () => {
      removeCardBadge(badge);
      card.removeAttribute('data-okt-stale');
    };

    if (!taskId || !isWatchedColumn(index, names)) return clear();

    const start = columnStart(card, taskId, index);
    const days = daysBetween(start, Date.now(), options.businessDays);
    const state =
      days >= options.alertDays ? 'alert' : days >= options.warnDays ? 'warn' : null;
    if (!state) return clear();

    const unit = options.businessDays ? 'días laborables' : 'días';
    const title = `${days} ${unit} en «${names[index] ?? 'esta columna'}» (desde el ${formatDate(start)})`;
    const label = `${days}d`;

    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'okt-stale';
      badge.setAttribute('data-okt', 'stale-tasks');
      cardBadgeRow(card).appendChild(badge);
    }
    if (badge.dataset.state !== state) badge.dataset.state = state;
    if (badge.dataset.label !== label) {
      badge.dataset.label = label;
      badge.innerHTML = `${CLOCK_ICON}<span>${label}</span>`;
    }
    if (badge.title !== title) {
      badge.title = title;
      badge.setAttribute('aria-label', title);
    }
    if (card.getAttribute('data-okt-stale') !== state) {
      card.setAttribute('data-okt-stale', state);
    }
  };

  const onCards = (cards: HTMLElement[]) => {
    const names = getColumnNames();
    for (const card of cards) decorate(card, names);
  };

  const unwatch = watchElements(CARD_SELECTOR, onCards);
  // Ages change with the date: refresh every now and then.
  const interval = window.setInterval(() => rescan(onCards), RESCAN_MS);

  return () => {
    window.clearInterval(interval);
    unwatch();
    removeStyle();
    document.querySelectorAll('.okt-stale').forEach(removeCardBadge);
    document
      .querySelectorAll('[data-okt-stale]')
      .forEach((el) => el.removeAttribute('data-okt-stale'));
  };
}
