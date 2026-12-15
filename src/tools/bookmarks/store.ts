/**
 * Marks (stars) and private notes per task, kept in the extension's local
 * storage under their own key: never sent anywhere, shared by every board
 * and tab, and exportable from Options.
 */

export const BOOKMARKS_KEY = 'okt.bookmarks';
export const EXPORT_KIND = 'opokanbantools-bookmarks';
const MAX_NOTE = 20_000;

export type Bookmark = {
  star?: boolean;
  note?: string;
  /** Task name when it was last marked or noted (for lists off the board). */
  name?: string;
  /** Board path (`/board/…`) where it was last seen. */
  board?: string;
  updatedAt: number;
};

export type Bookmarks = Record<string, Bookmark>;

const isEmpty = (b: Bookmark) => !b.star && !b.note?.trim();

/** Keeps only well-formed entries (storage or an imported file). */
export function sanitizeBookmarks(raw: unknown): Bookmarks {
  const out: Bookmarks = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !value || typeof value !== 'object') continue;
    const v = value as Record<string, unknown>;
    const b: Bookmark = {
      updatedAt: typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
    };
    if (v.star === true) b.star = true;
    if (typeof v.note === 'string' && v.note.trim()) b.note = v.note.slice(0, MAX_NOTE);
    if (typeof v.name === 'string' && v.name.trim()) b.name = v.name.trim().slice(0, 500);
    if (typeof v.board === 'string' && /^\/board\/[A-Za-z0-9_-]+$/.test(v.board)) b.board = v.board;
    if (!isEmpty(b)) out[id] = b;
  }
  return out;
}

export async function readBookmarks(): Promise<Bookmarks> {
  const result = await browser.storage.local.get(BOOKMARKS_KEY);
  return sanitizeBookmarks(result[BOOKMARKS_KEY]);
}

export async function writeBookmarks(all: Bookmarks): Promise<void> {
  await browser.storage.local.set({ [BOOKMARKS_KEY]: all });
}

/** Writes one after another, so quick edits never overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();

/** Merges `patch` into one task's entry; drops the entry when nothing is left. */
export function updateBookmark(id: string, patch: Partial<Bookmark>): Promise<Bookmarks> {
  const run = queue.then(async () => {
    const all = await readBookmarks();
    const next: Bookmark = { ...all[id], ...patch, updatedAt: Date.now() };
    if (!next.star) delete next.star;
    if (next.note !== undefined) {
      next.note = next.note.slice(0, MAX_NOTE);
      if (!next.note.trim()) delete next.note;
    }
    if (isEmpty(next)) delete all[id];
    else all[id] = next;
    await writeBookmarks(all);
    return all;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Calls `onChange` whenever the bookmarks change (any tab). */
export function watchBookmarks(onChange: (all: Bookmarks) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local' || !(BOOKMARKS_KEY in changes)) return;
    onChange(sanitizeBookmarks(changes[BOOKMARKS_KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
