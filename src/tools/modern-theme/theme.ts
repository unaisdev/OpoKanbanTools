import { accentStrong, normalizeHex } from '@/src/core/color';
import { getBoardData, getCurrentUserId } from '@/src/inject/boardData';
import { watchElements } from '@/src/inject/domWatcher';
import boardCss from './theme.css?inline';
import palettesCss from './palettes.css?inline';
import taskDialogCss from './taskDialog.css?inline';

// Palettes last: they override the base light / dark tokens.
const themeCss = `${boardCss}\n${taskDialogCss}\n${palettesCss}`;

export const THEME_MODES = ['auto', 'light', 'dark'] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

/** Style palettes; each has a light and a dark variant (see palettes.css). */
export const THEME_PALETTES = [
  { value: 'modern', label: 'Moderno' },
  { value: 'sepia', label: 'Sepia — tonos cálidos tipo papel' },
  { value: 'nord', label: 'Nord — azules fríos' },
  { value: 'solarized', label: 'Solarized' },
  { value: 'contrast', label: 'Alto contraste — accesibilidad' },
] as const;

export type ThemePalette = (typeof THEME_PALETTES)[number]['value'];

/** Preset accents shown as swatches in Options (any hex is accepted). */
export const ACCENT_PRESETS = [
  { value: '#6366f1', label: 'Índigo' },
  { value: '#3b82f6', label: 'Azul' },
  { value: '#14b8a6', label: 'Verde azulado' },
  { value: '#10b981', label: 'Esmeralda' },
  { value: '#8b5cf6', label: 'Violeta' },
  { value: '#f43f5e', label: 'Rosa' },
  { value: '#f97316', label: 'Naranja' },
  { value: '#64748b', label: 'Pizarra' },
] as const;

export const DEFAULT_ACCENT = ACCENT_PRESETS[0].value;

/** Accent names stored by the first version of the tool (select field). */
const LEGACY_ACCENTS: Record<string, string> = {
  indigo: '#6366f1',
  blue: '#3b82f6',
  teal: '#14b8a6',
  violet: '#8b5cf6',
  rose: '#f43f5e',
  orange: '#f97316',
};

export type ThemeOptions = {
  mode: ThemeMode;
  palette: ThemePalette;
  /** Hex color, e.g. `#6366f1`. */
  accent: string;
  compact: boolean;
  /** Task comments as cards (whole comment in one card, own ones marked). */
  commentCards: boolean;
  /** Board columns as rounded panels with gaps between them (Trello-like). */
  columnCards: boolean;
};

const ROOT_CLASS = 'okt-theme';
const STYLE_ATTR = 'modern-theme';

export function parseThemeOptions(
  config: Record<string, unknown>,
): ThemeOptions {
  const mode = THEME_MODES.includes(config.mode as ThemeMode)
    ? (config.mode as ThemeMode)
    : 'auto';
  const accent =
    normalizeHex(config.accent) ??
    (typeof config.accent === 'string' ? LEGACY_ACCENTS[config.accent] : null) ??
    DEFAULT_ACCENT;
  const palette =
    THEME_PALETTES.find((p) => p.value === config.palette)?.value ?? 'modern';
  return {
    mode,
    palette,
    accent,
    compact: config.compact === true,
    commentCards: config.commentCards !== false,
    columnCards: config.columnCards !== false,
  };
}

/**
 * Applies the modern theme to the KanbanFlow page.
 *
 * All rules in theme.css / taskDialog.css / palettes.css are scoped under `html.okt-theme`,
 * so mounting is: inject the stylesheet + set the root class, data attributes
 * and the accent custom properties. `auto` follows the OS color scheme live.
 */
export function mountModernTheme(options: ThemeOptions): () => void {
  const root = document.documentElement;

  const style = document.createElement('style');
  style.setAttribute('data-okt', STYLE_ATTR);
  style.textContent = themeCss;
  (document.head || root).appendChild(style);

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const applyMode = () => {
    const resolved =
      options.mode === 'auto' ? (media.matches ? 'dark' : 'light') : options.mode;
    root.dataset.oktThemeMode = resolved;
  };

  root.classList.add(ROOT_CLASS);
  root.dataset.oktDensity = options.compact ? 'compact' : 'comfortable';
  root.dataset.oktPalette = options.palette;
  if (options.columnCards) root.dataset.oktColumns = 'cards';
  // Inline on <html> so they win over the stylesheet defaults. The strong
  // variant is darkened until white text on it stays readable (header, timer).
  root.style.setProperty('--okt-accent', options.accent);
  root.style.setProperty('--okt-accent-strong', accentStrong(options.accent));
  applyMode();

  if (options.mode === 'auto') media.addEventListener('change', applyMode);

  const unwatchComments = options.commentCards ? mountCommentCards() : null;

  return () => {
    unwatchComments?.();
    media.removeEventListener('change', applyMode);
    style.remove();
    root.classList.remove(ROOT_CLASS);
    root.style.removeProperty('--okt-accent');
    root.style.removeProperty('--okt-accent-strong');
    delete root.dataset.oktThemeMode;
    delete root.dataset.oktDensity;
    delete root.dataset.oktPalette;
    delete root.dataset.oktColumns;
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
