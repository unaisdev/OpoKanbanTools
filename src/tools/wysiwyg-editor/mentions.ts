import { getBoardData } from '@/src/inject/boardData';
import { watchElements } from '@/src/inject/domWatcher';

/**
 * @mentions. KanbanFlow stores a mention as plain `@Full Name` text and
 * suggests names with jQuery textcomplete (`ul.textcomplete-dropdown` on
 * `<body>`, placed at the textarea's caret). In the visual editor the
 * textarea is hidden, so that dropdown ends up in a corner: the editor shows
 * its own `@` menu instead (avatar + name) and hides KanbanFlow's while it has
 * the focus. In Write mode KanbanFlow's dropdown is kept, with avatars added.
 */

export type MentionUser = { id: string; name: string; avatar: string | null };

const DROPDOWN_SELECTOR = '.textcomplete-dropdown';
/** Set on <html> while a visual editor has the focus. */
export const VISUAL_FOCUS_CLASS = 'okt-wysiwyg-focus';
const AVATAR_ATTR = 'data-okt';
const AVATAR_ID = 'mention-avatar';
const CACHE_MS = 30_000;

let cache: { at: number; users: MentionUser[] } | null = null;

/**
 * Avatar URL per user id, from KanbanFlow's own avatar CSS rules:
 * `.avatarimg_<userId>_<file> { background-image: url("/avatarimg/<userId>/<file>") }`.
 * Larger files win (56 px over 44 px).
 */
function avatarUrls(): Map<string, string> {
  const best = new Map<string, { url: string; size: number }>();
  const rule = /\.avatarimg_([A-Za-z0-9]+)_[^\s{,]*\s*\{[^}]*url\(["']?(\/avatarimg\/[\w./-]+)["']?\)/g;
  for (const style of document.querySelectorAll('style')) {
    const text = style.textContent ?? '';
    if (!text.includes('avatarimg_')) continue;
    for (const [, id, url] of text.matchAll(rule)) {
      if (!id || !url) continue;
      const size = Number(url.match(/-(\d+)\.\w+$/)?.[1] ?? 0);
      const current = best.get(id);
      if (!current || size > current.size) best.set(id, { url, size });
    }
  }
  return new Map(Array.from(best, ([id, { url }]) => [id, url]));
}

/** Board members, sorted by name (empty outside a board page). */
export function mentionUsers(): MentionUser[] {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.users;
  const data = getBoardData();
  const avatars = avatarUrls();
  const users = Array.from(data?.users.values() ?? [])
    .filter((u) => u.fullName.trim())
    .map((u) => ({ id: u.id, name: u.fullName.trim(), avatar: avatars.get(u.id) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  cache = { at: Date.now(), users };
  return users;
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

/** Round avatar (photo, or initials when the user has none). */
export function avatarElement(user: MentionUser): HTMLElement {
  const el = document.createElement('span');
  el.className = 'okt-mention-avatar';
  el.setAttribute('aria-hidden', 'true');
  if (user.avatar) el.style.backgroundImage = `url("${user.avatar}")`;
  else el.textContent = initials(user.name);
  return el;
}

/** Adds avatars to KanbanFlow's own mention dropdown (Write mode). */
function decorateDropdowns(dropdowns: HTMLElement[]): void {
  const byName = new Map(mentionUsers().map((u) => [u.name.toLowerCase(), u]));
  for (const dropdown of dropdowns) {
    dropdown.classList.add('okt-mention-dropdown');
    for (const link of dropdown.querySelectorAll<HTMLElement>('.textcomplete-item > a')) {
      if (link.querySelector(`[${AVATAR_ATTR}="${AVATAR_ID}"]`)) continue;
      const user = byName.get((link.textContent ?? '').trim().toLowerCase());
      if (!user) continue;
      const avatar = avatarElement(user);
      avatar.setAttribute(AVATAR_ATTR, AVATAR_ID);
      link.prepend(avatar);
    }
  }
}

export function mountMentions(): () => void {
  const unwatch = watchElements(DROPDOWN_SELECTOR, decorateDropdowns);
  return () => {
    unwatch();
    document.documentElement.classList.remove(VISUAL_FOCUS_CLASS);
    for (const dropdown of document.querySelectorAll(DROPDOWN_SELECTOR)) {
      dropdown.classList.remove('okt-mention-dropdown');
      dropdown.querySelectorAll(`[${AVATAR_ATTR}="${AVATAR_ID}"]`).forEach((a) => a.remove());
    }
  };
}

/** Hides KanbanFlow's dropdown (it opens from the hidden textarea). */
export function hideKanbanFlowDropdowns(): void {
  for (const dropdown of document.querySelectorAll<HTMLElement>(DROPDOWN_SELECTOR)) {
    dropdown.style.display = 'none';
  }
}
