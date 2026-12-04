/**
 * Unsaved drafts of KanbanFlow's description / comment editors, kept in the
 * page's localStorage so closing a task without saving does not lose text.
 */

const PREFIX = 'okt-wysiwyg-draft:';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export type Draft = {
  /** Editor content when the draft was stored. */
  markdown: string;
  /** Saved content the draft started from. */
  original: string;
  savedAt: number;
};

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Storage key for an editor: the description of a task, its new-comment box,
 * or an existing comment (identified by its original text).
 */
export function draftKey(
  taskKey: string,
  kind: 'description' | 'comment',
  original: string,
): string {
  if (kind === 'description') return `${PREFIX}${taskKey}:description`;
  return `${PREFIX}${taskKey}:comment:${original ? hash(original) : 'new'}`;
}

export function readDraft(key: string): Draft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (typeof draft.markdown !== 'string' || typeof draft.savedAt !== 'number') return null;
    if (Date.now() - draft.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, draft: Draft): void {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: drafts are best effort.
  }
}

export function removeDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Drops drafts older than two weeks. */
export function pruneDrafts(): void {
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        const draft = JSON.parse(localStorage.getItem(key) ?? '') as Draft;
        if (!(now - draft.savedAt <= MAX_AGE_MS)) localStorage.removeItem(key);
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
}

export function timeAgo(ms: number): string {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'ayer' : `hace ${days} días`;
}
