/**
 * Read-only access to the data KanbanFlow embeds in the board page.
 *
 * The board HTML has an inline `<script>` with `window.kf_board.bootstrap({...})`
 * holding columns, users, custom field definitions and every loaded task. The
 * content script runs in an isolated world (no access to `window.kf_board`), so
 * we parse the script text. The data is a snapshot from page load: live edits
 * arrive over KanbanFlow's socket and are NOT reflected here, so tools must
 * prefer the live DOM where possible and treat this as a complement.
 */

export type BoardColumn = {
  id: string;
  name: string;
};

export type BoardTask = {
  id: string;
  columnId: string;
  /** ms since epoch when the task entered its column (at page load). */
  columnAddedAt: number | null;
  /** ms since epoch when the task was created. */
  createdAt: number | null;
  /** Custom field values keyed by field name (e.g. `Link PR`). */
  customFields: Record<string, string>;
  memberIds: string[];
  /** Markdown description at page load ('' when empty). */
  description: string;
};

export type BoardUser = {
  id: string;
  fullName: string;
};

/** A stretch of time the current user logged on one task. */
export type TimeSegment = {
  taskId: string;
  /** ms since epoch. */
  start: number;
  end: number;
};

/** The current user's timer when the page loaded. */
export type TimerSnapshot = {
  running: boolean;
  taskId: string | null;
  /** ms since epoch the current stretch started (running only). */
  since: number | null;
  mode: string | null;
};

export type BoardData = {
  /** Current user id (matches `avatarimg_<id>_…` avatar classes). */
  userId: string | null;
  columns: BoardColumn[];
  users: Map<string, BoardUser>;
  tasks: Map<string, BoardTask>;
  /** Time the current user logged today, up to page load (finished stretches). */
  todayLog: TimeSegment[];
  timer: TimerSnapshot | null;
  loadedAt: number;
};

type RawWorkEntry = {
  userId?: string;
  startTimestamp?: string;
  timerMode?: string;
  actions?: Array<{
    taskId?: string;
    end?: { timestamp?: string };
  }>;
};

type RawBootstrap = {
  userId?: string;
  columns?: Array<{ uniqueId?: string; name?: string }>;
  users?: Array<{ _id?: string; fullName?: string }>;
  customFields?: Array<{ _id?: string; name?: string }>;
  timerLogData?: {
    workEntries?: RawWorkEntry[];
    manualTimeEntries?: Array<{
      userId?: string;
      taskId?: string;
      startTimestamp?: string;
      endTimestamp?: string;
    }>;
  };
  timerState?: {
    clients?: Array<{
      userId?: string;
      mode?: string;
      selectedTaskId?: string;
      workEntry?: RawWorkEntry;
    }>;
  };
  taskSections?: Array<{
    tasks?: Array<{
      _id?: string;
      columnId?: string;
      columnAddTimestamp?: string | number;
      createdTimestamp?: string | number;
      customFields?: Array<{ customFieldId?: string; value?: unknown }>;
      members?: Array<{ userId?: string }>;
      description?: string;
    }>;
  }>;
};

const MARKER = 'kf_board.bootstrap(';

let cache: { key: string; data: BoardData | null } | null = null;

function parseBootstrap(): RawBootstrap | null {
  for (const script of document.querySelectorAll('script:not([src])')) {
    const text = script.textContent ?? '';
    const start = text.indexOf(MARKER);
    if (start === -1) continue;
    const json = text
      .slice(start + MARKER.length, text.lastIndexOf(')'))
      // The page splits `"<scri" + "pt"` style literals; join them back.
      .replace(/(?<!\\)"\s*\+\s*"/g, '');
    try {
      return JSON.parse(json) as RawBootstrap;
    } catch {
      // Not the bootstrap call (or an unexpected format): keep looking.
    }
  }
  console.warn('[OpoKanbanTools] Board data not found; some features are limited.');
  return null;
}

function toTimestamp(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function build(raw: RawBootstrap): BoardData {
  const fieldNames = new Map<string, string>();
  for (const def of raw.customFields ?? []) {
    if (def._id && def.name) fieldNames.set(def._id, def.name);
  }

  const tasks = new Map<string, BoardTask>();
  for (const section of raw.taskSections ?? []) {
    for (const t of section.tasks ?? []) {
      if (!t._id || !t.columnId) continue;
      const customFields: Record<string, string> = {};
      for (const cf of t.customFields ?? []) {
        const name = cf.customFieldId && fieldNames.get(cf.customFieldId);
        if (name && typeof cf.value === 'string') customFields[name] = cf.value;
      }
      tasks.set(t._id, {
        id: t._id,
        columnId: t.columnId,
        columnAddedAt: toTimestamp(t.columnAddTimestamp),
        createdAt: toTimestamp(t.createdTimestamp),
        customFields,
        memberIds: (t.members ?? [])
          .map((m) => m.userId)
          .filter((id): id is string => Boolean(id)),
        description: typeof t.description === 'string' ? t.description : '',
      });
    }
  }

  const { todayLog, timer } = buildTimer(raw);

  const users = new Map<string, BoardUser>();
  for (const u of raw.users ?? []) {
    if (u._id) users.set(u._id, { id: u._id, fullName: u.fullName ?? '' });
  }

  return {
    userId: raw.userId ?? null,
    columns: (raw.columns ?? [])
      .filter((c) => c.uniqueId)
      .map((c) => ({ id: c.uniqueId as string, name: c.name ?? '' })),
    users,
    tasks,
    todayLog,
    timer,
    loadedAt: Date.now(),
  };
}

/**
 * Splits a work entry into one stretch per task: each action ends a stretch
 * that started at the entry's start or at the previous action's end. The
 * last action of a running entry has no end yet (left out here).
 */
function entrySegments(entry: RawWorkEntry): { done: TimeSegment[]; openFrom: number | null; openTask: string | null } {
  const done: TimeSegment[] = [];
  let from = toTimestamp(entry.startTimestamp);
  let openTask: string | null = null;
  for (const action of entry.actions ?? []) {
    const end = toTimestamp(action.end?.timestamp);
    if (end === null) {
      openTask = action.taskId ?? null;
      break;
    }
    if (from !== null && action.taskId && end > from) {
      done.push({ taskId: action.taskId, start: from, end });
    }
    from = end;
  }
  return { done, openFrom: openTask ? from : null, openTask };
}

function buildTimer(raw: RawBootstrap): { todayLog: TimeSegment[]; timer: TimerSnapshot | null } {
  const me = raw.userId;
  const todayLog: TimeSegment[] = [];
  for (const entry of raw.timerLogData?.workEntries ?? []) {
    if (me && entry.userId && entry.userId !== me) continue;
    todayLog.push(...entrySegments(entry).done);
  }
  for (const manual of raw.timerLogData?.manualTimeEntries ?? []) {
    if (me && manual.userId && manual.userId !== me) continue;
    const start = toTimestamp(manual.startTimestamp);
    const end = toTimestamp(manual.endTimestamp);
    if (manual.taskId && start !== null && end !== null && end > start) {
      todayLog.push({ taskId: manual.taskId, start, end });
    }
  }

  const client = raw.timerState?.clients?.find((c) => c.userId === me);
  if (!client) return { todayLog, timer: null };
  const running = client.mode === 'running';
  const open = running && client.workEntry ? entrySegments(client.workEntry) : null;
  if (open) todayLog.push(...open.done);
  return {
    todayLog,
    timer: {
      running,
      taskId: open?.openTask ?? client.selectedTaskId ?? null,
      since: open?.openFrom ?? null,
      mode: client.workEntry?.timerMode ?? null,
    },
  };
}

/** Board snapshot for the current page (memoized per board URL). */
export function getBoardData(): BoardData | null {
  const key = location.pathname;
  if (cache?.key === key) return cache.data;
  const raw = parseBootstrap();
  cache = { key, data: raw ? build(raw) : null };
  return cache.data;
}

/** Column headers in board order (live DOM). */
export function getColumnNames(): string[] {
  return Array.from(document.querySelectorAll('.columnHeader-name')).map(
    (el) => el.textContent?.trim() ?? '',
  );
}

/**
 * Index of the column a card is in (live DOM). Rows start with the swimlane
 * header cell, so the column index is `cellIndex - 1`.
 */
export function getCardColumnIndex(card: HTMLElement): number {
  const cell = card.closest<HTMLTableCellElement>('td.board-taskListCell');
  if (!cell) return -1;
  const row = cell.parentElement;
  const offset = row?.querySelector(':scope > .board-swimlane-header') ? 1 : 0;
  return cell.cellIndex - offset;
}

/** Current user's id from the header avatar (`avatarimg_<id>_…`). */
export function getCurrentUserId(): string | null {
  const avatar = document.querySelector('.menuLinks-avatar');
  const match = avatar?.className.match(/avatarimg_([^_\s]+)_/);
  return match?.[1] ?? getBoardData()?.userId ?? null;
}
