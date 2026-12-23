import { isPollingTab } from '@/src/inject/pollingTab';

/**
 * KanbanFlow task relations ("Relates to", "Depends on", "Required by").
 *
 * The board snapshot only says whether a task has relations; the list comes
 * from `GET /task/<id>/relations`, the same call the task dialog makes. That
 * endpoint answers 429 to bursts, so requests go one at a time with a gap,
 * and results are cached per board in localStorage.
 */

export type RelationKind = 'dependsOn' | 'requiredBy' | 'relatesTo';

export type Relation = {
  /** Relation id. */
  id: string;
  kind: RelationKind;
  /** The other task. */
  taskId: string;
  name: string;
  color: string;
  boardId: string;
  boardName: string;
  /** Column and swimlane of the other task when the list was fetched. */
  column: string;
  swimlane: string;
};

type RawRelation = {
  _id?: string;
  fromTaskId?: string;
  toTaskId?: string;
  relationType?: string;
  relatedTaskModel?: {
    taskId?: string;
    taskName?: string;
    taskColor?: string;
    taskBoardId?: string;
    taskBoardName?: string;
    taskColumnName?: string;
    taskSwimlaneName?: string;
  };
};

type Entry = { at: number; list: Relation[] };

const GAP_MS = 350;
const BACKOFF_MS = 5000;
const MAX_TRIES = 3;
const KEEP_MS = 24 * 3_600_000;
/**
 * Most relation requests per hour in this browser (every tab and board
 * together). A task opened by hand is always loaded.
 */
export const MAX_PER_HOUR = 200;
const BUDGET_KEY = 'okt-relations-budget';

/** Counts one request against the hourly budget; false when it is spent. */
function spendBudget(always: boolean): boolean {
  const hour = Math.floor(Date.now() / 3_600_000);
  let used = 0;
  try {
    const raw = JSON.parse(localStorage.getItem(BUDGET_KEY) ?? 'null') as { hour?: number; used?: number } | null;
    if (raw?.hour === hour && typeof raw.used === 'number') used = raw.used;
  } catch {
    // Unreadable: start the hour again.
  }
  if (!always && used >= MAX_PER_HOUR) return false;
  try {
    localStorage.setItem(BUDGET_KEY, JSON.stringify({ hour, used: used + 1 }));
  } catch {
    // Not counted.
  }
  return true;
}

/** Relations of `taskId` as KanbanFlow returns them, seen from that task. */
export function normalize(taskId: string, raw: RawRelation[]): Relation[] {
  const out: Relation[] = [];
  for (const r of raw) {
    const other = r.relatedTaskModel;
    const otherId = other?.taskId ?? (r.fromTaskId === taskId ? r.toTaskId : r.fromTaskId);
    if (!r._id || !otherId) continue;
    const outgoing = r.fromTaskId === taskId;
    let kind: RelationKind = 'relatesTo';
    if (r.relationType === 'dependsOn') kind = outgoing ? 'dependsOn' : 'requiredBy';
    else if (r.relationType === 'requiredBy') kind = outgoing ? 'requiredBy' : 'dependsOn';
    out.push({
      id: r._id,
      kind,
      taskId: otherId,
      name: other?.taskName ?? '',
      color: other?.taskColor ?? '',
      boardId: other?.taskBoardId ?? '',
      boardName: other?.taskBoardName ?? '',
      column: other?.taskColumnName ?? '',
      swimlane: other?.taskSwimlaneName ?? '',
    });
  }
  return out;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cache plus a one-at-a-time request queue. `request` queues the tasks whose
 * list is missing or older than `ttl`; listeners hear about every update.
 */
export class RelationStore {
  private readonly data = new Map<string, Entry>();
  private readonly queue: string[] = [];
  private readonly queued = new Set<string>();
  /** Queued by hand (a task opened, a relation changed): skip the limits. */
  private readonly forced = new Set<string>();
  private readonly onStorage = (e: StorageEvent) => {
    if (e.key === this.storageKey && e.newValue) this.merge(e.newValue);
  };
  private readonly listeners = new Set<(taskId: string) => void>();
  private running = false;
  private disposed = false;
  private saveTimer: number | null = null;

  constructor(
    private readonly storageKey: string,
    private readonly ttl: number,
  ) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Record<string, Entry>;
      for (const [id, entry] of Object.entries(saved)) {
        if (entry && Array.isArray(entry.list) && Date.now() - entry.at < KEEP_MS) {
          this.data.set(id, entry);
        }
      }
    } catch {
      // Unreadable cache: start empty.
    }
    // Another tab (the one doing the refreshes) saved newer lists.
    window.addEventListener('storage', this.onStorage);
  }

  private merge(text: string): void {
    let saved: Record<string, Entry>;
    try {
      saved = JSON.parse(text) as Record<string, Entry>;
    } catch {
      return;
    }
    for (const [id, entry] of Object.entries(saved)) {
      const mine = this.data.get(id);
      if (!entry || !Array.isArray(entry.list) || (mine && mine.at >= entry.at)) continue;
      const changed = JSON.stringify(mine?.list) !== JSON.stringify(entry.list);
      this.data.set(id, entry);
      if (changed) for (const listener of this.listeners) listener(id);
    }
  }

  get(taskId: string): Relation[] | undefined {
    return this.data.get(taskId)?.list;
  }

  /** Task ids whose cached list mentions `taskId`. */
  relatedTo(taskId: string): string[] {
    const out: string[] = [];
    for (const [id, entry] of this.data) {
      if (entry.list.some((r) => r.taskId === taskId)) out.push(id);
    }
    return out;
  }

  onChange(listener: (taskId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(taskId: string, list: Relation[]): void {
    const prev = this.data.get(taskId)?.list;
    this.data.set(taskId, { at: Date.now(), list });
    this.scheduleSave();
    if (JSON.stringify(prev) !== JSON.stringify(list)) {
      for (const listener of this.listeners) listener(taskId);
    }
  }

  /** Forgets a task (it no longer has relations). */
  clear(taskId: string): void {
    if (!this.data.has(taskId)) return;
    this.set(taskId, []);
  }

  /**
   * Queues the tasks that need a (re)load; `force` ignores the cache age and
   * the limits. Without it: nothing while the tab is hidden, and refreshing a
   * list already loaded is left to the polling tab (see `pollingTab.ts`).
   */
  request(taskIds: string[], force = false): void {
    if (!force && document.hidden) return;
    let polling: boolean | null = null;
    for (const id of taskIds) {
      const entry = this.data.get(id);
      const fresh = entry && Date.now() - entry.at < this.ttl;
      if (!force) {
        if (fresh) continue;
        if (entry && !(polling ??= isPollingTab())) continue;
      }
      if (force) this.forced.add(id);
      if (this.queued.has(id)) continue;
      this.queued.add(id);
      if (force) this.queue.unshift(id);
      else this.queue.push(id);
    }
    void this.pump();
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('storage', this.onStorage);
    this.queue.length = 0;
    this.queued.clear();
    this.forced.clear();
    this.listeners.clear();
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.save();
    }
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (!this.disposed && this.queue.length) {
        const id = this.queue.shift()!;
        const forced = this.forced.delete(id);
        if (!forced && (document.hidden || !spendBudget(false))) {
          // Hidden, or the hourly budget is spent: the next scan asks again.
          this.queued.delete(id);
          continue;
        }
        if (forced) spendBudget(true);
        let list: Relation[] | null = null;
        for (let attempt = 1; attempt <= MAX_TRIES && !this.disposed; attempt++) {
          const res = await fetch(`/task/${encodeURIComponent(id)}/relations`, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          }).catch(() => null);
          if (res?.status === 429) {
            await sleep(BACKOFF_MS * attempt);
            continue;
          }
          if (res?.ok) {
            const raw = (await res.json().catch(() => null)) as RawRelation[] | null;
            if (Array.isArray(raw)) list = normalize(id, raw);
          }
          break;
        }
        this.queued.delete(id);
        if (list && !this.disposed) this.set(id, list);
        await sleep(GAP_MS);
      }
    } finally {
      this.running = false;
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, 1000);
  }

  private save(): void {
    const out: Record<string, Entry> = {};
    for (const [id, entry] of this.data) {
      if (entry.list.length && Date.now() - entry.at < KEEP_MS) out[id] = entry;
    }
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(out));
    } catch {
      // Storage full or blocked: the cache lives in memory only.
    }
  }
}
