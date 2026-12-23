import { getBoardData, getCurrentUserId } from '@/src/inject/boardData';
import { watchElements } from '@/src/inject/domWatcher';
import { mountBoardExtras } from './boardExtras';
import boardCss from './theme.css?inline';
import customCss from './custom.css?inline';
import extrasCss from './extras.css?inline';
import palettesCss from './palettes.css?inline';
import taskDialogCss from './taskDialog.css?inline';
import type { ThemeMode, ThemeOptions } from './options';
import { THEME_ATTRS, THEME_PROPS, themeState, type ThemeContext } from './state';

export * from './options';

// Palettes override the base light / dark tokens; the personalization
// options (custom.css, extras.css) come last so they win over a palette.
export const themeCss = `${boardCss}\n${taskDialogCss}\n${palettesCss}\n${customCss}\n${extrasCss}`;

const ROOT_CLASS = 'okt-theme';
const STYLE_ATTR = 'modern-theme';

/** Board id (from the URL) and name (from the header), for per-board themes. */
export function currentBoard(): { id: string; name: string } {
  const id = location.pathname.match(/\/board\/([^/?#]+)/)?.[1] ?? '';
  const name =
    document.querySelector('.boardHeader-boardName')?.textContent?.trim() ??
    document.title.replace(/^[\d:]+\s+/, '').replace(/\s+-\s+KanbanFlow$/, '');
  return { id, name };
}

export type MountHooks = {
  /** Saves a new mode (light / dark button in the header). */
  saveMode: (mode: ThemeMode) => void;
};

/**
 * Applies the modern theme to the KanbanFlow page.
 *
 * All rules in the stylesheets are scoped under `html.okt-theme`, so mounting
 * is: inject the stylesheet, set the root class, and apply the attributes /
 * custom properties computed by `themeState`. `auto` follows the OS color
 * scheme live; `schedule` is re-checked every minute.
 */
export function mountModernTheme(options: ThemeOptions, hooks?: MountHooks): () => void {
  const root = document.documentElement;
  let current = options;

  const style = document.createElement('style');
  style.setAttribute('data-okt', STYLE_ATTR);
  style.textContent = themeCss;
  (document.head || root).appendChild(style);

  const generated = document.createElement('style');
  generated.setAttribute('data-okt', `${STYLE_ATTR}-generated`);
  (document.head || root).appendChild(generated);

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const context = (): ThemeContext => {
    const now = new Date();
    return {
      systemDark: media.matches,
      minute: now.getHours() * 60 + now.getMinutes(),
      board: currentBoard(),
    };
  };

  const apply = () => {
    const state = themeState(current, context());
    for (const [name, value] of Object.entries(state.attrs)) {
      if (value === null) root.removeAttribute(name);
      else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
    }
    for (const [name, value] of Object.entries(state.props)) {
      if (value === null) root.style.removeProperty(name);
      else root.style.setProperty(name, value);
    }
    if (generated.textContent !== state.css) generated.textContent = state.css;
  };

  root.classList.add(ROOT_CLASS);
  apply();

  media.addEventListener('change', apply);
  const timer = window.setInterval(() => {
    if (current.mode === 'schedule') apply();
  }, 60_000);

  const unwatchComments = options.commentCards ? mountCommentCards() : null;
  const unmountExtras = mountBoardExtras(options, {
    optionMode: () => current.mode,
    setMode: (mode) => {
      // Apply at once; saving re-mounts the theme with the stored config.
      current = { ...current, mode };
      apply();
      hooks?.saveMode(mode);
    },
  });

  return () => {
    unmountExtras();
    unwatchComments?.();
    window.clearInterval(timer);
    media.removeEventListener('change', apply);
    style.remove();
    generated.remove();
    root.classList.remove(ROOT_CLASS);
    for (const name of THEME_ATTRS) root.removeAttribute(name);
    for (const name of THEME_PROPS) root.style.removeProperty(name);
  };
}

const OWN_ATTR = 'data-okt-own';

/**
 * Comment cards: the styles live in taskDialog.css (under
 * `[data-okt-comments='cards']`); here we only mark the current user's own
 * comments (photo avatar `avatarimg_<userId>_…`, or the author's name).
 */
function mountCommentCards(): () => void {
  const root = document.documentElement;
  root.dataset.oktComments = 'cards';
  const userId = getCurrentUserId();
  const fullName = userId
    ? (getBoardData()?.users.get(userId)?.fullName ?? '').trim()
    : '';

  const isOwn = (comment: HTMLElement): boolean => {
    const avatar = comment.querySelector<HTMLElement>('.taskDetails-commentAuthorAvatar');
    if (userId && avatar?.className.includes(`avatarimg_${userId}_`)) return true;
    const author = comment.querySelector('.taskDetails-commentAuthor')?.textContent?.trim();
    return Boolean(fullName && author === fullName);
  };

  const unwatch = watchElements('.taskDetails-comment', (comments) => {
    for (const comment of comments) {
      const own = isOwn(comment);
      if (comment.hasAttribute(OWN_ATTR) !== own) comment.toggleAttribute(OWN_ATTR, own);
    }
  });

  return () => {
    unwatch();
    delete root.dataset.oktComments;
    document
      .querySelectorAll(`.taskDetails-comment[${OWN_ATTR}]`)
      .forEach((el) => el.removeAttribute(OWN_ATTR));
  };
}
