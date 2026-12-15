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

  /** Queues the tasks that need a (re)load; `force` ignores the cache age. */
  request(taskIds: string[], force = false): void {
    for (const id of taskIds) {
      const entry = this.data.get(id);
      const fresh = entry && Date.now() - entry.at < this.ttl;
      if ((fresh && !force) || this.queued.has(id)) continue;
      this.queued.add(id);
      if (force) this.queue.unshift(id);
      else this.queue.push(id);
    }
    void this.pump();
  }

  dispose(): void {
    this.disposed = true;
    this.queue.length = 0;
    this.queued.clear();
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
