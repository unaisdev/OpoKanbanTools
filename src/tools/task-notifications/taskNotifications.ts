import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  rescan,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import { isPollingTab, onPollingTab } from '@/src/inject/pollingTab';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import css from './taskNotifications.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const BADGE_CLASS = 'okt-notif';
const SEEN_KEY = 'okt-notif-seen';
const SEEN_TTL_MS = 30 * 86_400_000;
/** Unread count check; only the polling tab does it (see `pollingTab.ts`). */
const POLL_MS = 3 * 60_000;
const MAX_PAGES = 4;

export type TaskNotificationsOptions = {
  /** Show the info badge for unread changes (assigned, moved…). */
  changes: boolean;
};

/** KanbanFlow notification as `/notification-notifications` returns it. */
type RawNotification = {
  notificationId?: string;
  notificationType?: string;
  createdTimestamp?: string;
  read?: boolean;
  data?: {
    taskId?: string;
    taskName?: string;
    byUserFullName?: string;
    taskCommentText?: string;
    columnName?: string;
    toColumnName?: string;
  };
};

type RawPage = {
  notifications?: RawNotification[];
  hasMore?: boolean;
  nextCreatedTimestamp?: string;
  nextId?: string;
};

type Kind = 'comment' | 'change';

type Notice = {
  id: string;
  kind: Kind;
  type: string;
  createdAt: string;
  by: string;
  comment: string;
};

/** Comment-related notifications get the bell; the rest of the task ones, the info icon. */
const COMMENT_TYPES = new Set([
  'mentionedInTaskComment',
  'watchedTaskCommented',
  'taskCommentedInColumn',
  'taskCommentReactionAdded',
]);

const TYPE_TEXT: Record<string, string> = {
  mentionedInTaskComment: 'te mencionó en un comentario',
  watchedTaskCommented: 'comentó',
  taskCommentedInColumn: 'comentó',
  taskCommentReactionAdded: 'reaccionó a tu comentario',
  taskAssigned: 'te asignó la tarea',
  taskUnassigned: 'te quitó de la tarea',
  taskMoved: 'movió la tarea',
  taskMovedToColumn: 'movió la tarea a una columna que sigues',
  taskCreatedInColumn: 'creó la tarea en una columna que sigues',
  taskDueDateBefore: 'fecha de vencimiento próxima',
  taskDueDatePassed: 'fecha de vencimiento pasada',
  taskDueDatePassedInColumn: 'fecha de vencimiento pasada',
  taskRestored: 'restauró la tarea',
  subTaskAssigned: 'te asignó una subtarea',
  subTaskUnassigned: 'te quitó de una subtarea',
};

const BELL_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25a3.75 3.75 0 0 0-3.75 3.75v2.4L3 10.5v.75h10v-.75l-1.25-2.1V6A3.75 3.75 0 0 0 8 2.25Z" fill="currentColor"/><path d="M6.5 12.5a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
const INFO_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 7.25v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="5" r="0.95" fill="currentColor"/></svg>`;

function readSeen(): Record<string, string> {
  try {
    const value = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function writeSeen(seen: Record<string, string>): void {
  const limit = new Date(Date.now() - SEEN_TTL_MS).toISOString();
  for (const [id, at] of Object.entries(seen)) if (at < limit) delete seen[id];
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Storage blocked: badges come back after reload.
  }
}

async function getJson<T>(path: string, params?: Record<string, string>): Promise<T | null> {
  const url = new URL(path, location.origin);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Unread notifications that point to a task, newest first, grouped by task. */
async function fetchUnread(): Promise<Map<string, Notice[]>> {
  const byTask = new Map<string, Notice[]>();
  let params: Record<string, string> | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await getJson<RawPage>('/notification-notifications', params);
    const list = data?.notifications ?? [];
    for (const n of list) {
      const taskId = n.data?.taskId;
      if (n.read || !taskId || !n.notificationId || !n.notificationType) continue;
      const notice: Notice = {
        id: n.notificationId,
        kind: COMMENT_TYPES.has(n.notificationType) ? 'comment' : 'change',
        type: n.notificationType,
        createdAt: n.createdTimestamp ?? '',
        by: n.data?.byUserFullName ?? '',
        comment: n.data?.taskCommentText ?? '',
      };
      if (!byTask.has(taskId)) byTask.set(taskId, []);
      byTask.get(taskId)!.push(notice);
    }
    // Unread ones come first: a read one on the page means we are done.
    if (!data?.hasMore || list.some((n) => n.read) || !data.nextCreatedTimestamp || !data.nextId) {
      break;
    }
    params = { nextCreatedTimestamp: data.nextCreatedTimestamp, nextId: data.nextId };
  }
  return byTask;
}

function whenText(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date().toDateString() === date.toDateString();
  const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return today
    ? `hoy ${time}`
    : `${date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} ${time}`;
}

function noticeLine(n: Notice): string {
  const what = TYPE_TEXT[n.type] ?? n.type.replace(/([A-Z])/g, ' $1').toLowerCase();
  const head = `${n.by ? `${n.by} ` : ''}${what} · ${whenText(n.createdAt)}`;
  const comment = n.comment.replace(/\s+/g, ' ').trim();
  return comment ? `${head}\n  «${comment.length > 120 ? `${comment.slice(0, 117)}…` : comment}»` : head;
}

/**
 * Bell (comments, mentions) and info (assigned, moved…) badges on the cards
 * with unread KanbanFlow notifications. The list comes from KanbanFlow's own
 * notification endpoint, polled every minute while the tab is visible.
 * Opening the task hides its badges in this browser; reading the
 * notifications in KanbanFlow's bell clears them everywhere.
 */
export function mountTaskNotifications(options: TaskNotificationsOptions): () => void {
  const removeStyle = mountStyle('task-notifications-style', css);
  let unread = new Map<string, Notice[]>();
  let lastCount: string | null = null;
  let stopped = false;
  const seen = readSeen();

  /** Unread notices of a task newer than when it was last opened here. */
  const pending = (taskId: string): Notice[] => {
    const since = seen[taskId] ?? '';
    return (unread.get(taskId) ?? []).filter(
      (n) => n.createdAt > since && (options.changes || n.kind === 'comment'),
    );
  };

  const markSeen = (taskId: string): void => {
    const latest = (unread.get(taskId) ?? [])[0]?.createdAt;
    if (!latest || (seen[taskId] ?? '') >= latest) return;
    seen[taskId] = latest;
    writeSeen(seen);
    document
      .querySelectorAll<HTMLElement>(`${CARD_SELECTOR}[data-taskid="${taskId}"]`)
      .forEach((card) => decorate([card]));
  };

  const badge = (kind: Kind, list: Notice[], card: HTMLElement): HTMLElement => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `${BADGE_CLASS} ${BADGE_CLASS}--${kind}`;
    el.dataset.key = `${kind}:${list.map((n) => n.id).join(',')}`;
    el.innerHTML = kind === 'comment' ? BELL_ICON : INFO_ICON;
    if (list.length > 1) {
      const count = document.createElement('span');
      count.textContent = String(list.length);
      el.append(count);
    }
    const title =
      kind === 'comment'
        ? `${list.length} notificación${list.length > 1 ? 'es' : ''} sin leer`
        : `${list.length} cambio${list.length > 1 ? 's' : ''} sin leer`;
    el.title = `${title}:\n${list.map(noticeLine).join('\n')}`;
    el.setAttribute('aria-label', title);
    swallowCardEvents(el);
    el.addEventListener('click', () => {
      const id = card.dataset.taskid ?? '';
      markSeen(id);
      card.querySelector<HTMLElement>('.task-name')?.click();
    });
    return el;
  };

  const decorate = (cards: HTMLElement[]): void => {
    for (const card of cards) {
      const id = card.dataset.taskid ?? '';
      const notices = id ? pending(id) : [];
      for (const kind of ['comment', 'change'] as const) {
        const list = notices.filter((n) => n.kind === kind);
        const current = card.querySelector<HTMLElement>(
          `:scope > .okt-card-badges > .${BADGE_CLASS}--${kind}`,
        );
        const key = `${kind}:${list.map((n) => n.id).join(',')}`;
        if (!list.length) {
          removeCardBadge(current);
          continue;
        }
        if (current?.dataset.key === key) continue;
        const next = badge(kind, list, card);
        if (current) current.replaceWith(next);
        else cardBadgeRow(card).append(next);
      }
    }
  };

  const refresh = async (force = false): Promise<void> => {
    if (document.hidden && !force) return;
    const count = await getJson<number | string>('/notification-unread-count');
    if (stopped) return;
    const key = String(count ?? '');
    if (!force && key === lastCount) return;
    lastCount = key;
    unread = Number(count) > 0 ? await fetchUnread() : new Map();
    if (stopped) return;
    rescan(decorate);
  };

  // A task opened (from the card, a badge, search…) counts as seen.
  const onDetails = (list: HTMLElement[]): void => {
    for (const details of list) {
      const id = scrapeTaskContext(details).taskId;
      if (id && unread.has(id)) markSeen(id);
    }
  };

  const onVisible = (): void => {
    if (!document.hidden && isPollingTab()) void refresh();
  };

  const unwatchCards = watchElements(CARD_SELECTOR, decorate);
  const unwatchDetails = watchElements('.taskDetails', onDetails);
  document.addEventListener('visibilitychange', onVisible);
  // KanbanFlow's bell marks notifications read: check soon after it closes.
  const onClick = (e: MouseEvent): void => {
    const target = e.target as Element | null;
    if (target?.closest?.('.menuLinks-notifications, .notificationCenter-overlay')) {
      window.setTimeout(() => void refresh(true), 1500);
    }
  };
  document.addEventListener('click', onClick, true);
  const timer = window.setInterval(() => {
    if (isPollingTab()) void refresh();
  }, POLL_MS);
  const offPolling = onPollingTab(() => void refresh());
  void refresh(true);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    offPolling();
    document.removeEventListener('visibilitychange', onVisible);
    document.removeEventListener('click', onClick, true);
    unwatchCards();
    unwatchDetails();
    document.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => removeCardBadge(el));
    removeStyle();
  };
}
