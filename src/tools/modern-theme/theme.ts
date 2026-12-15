import { accentStrong, normalizeHex } from '@/src/core/color';
import { getBoardData, getCurrentUserId } from '@/src/inject/boardData';
import { watchElements } from '@/src/inject/domWatcher';
import boardCss from './theme.css?inline';
import customCss from './custom.css?inline';
import palettesCss from './palettes.css?inline';
import taskDialogCss from './taskDialog.css?inline';

// Palettes override the base light / dark tokens; the personalization
// options (custom.css) come last so they win over a palette.
const themeCss = `${boardCss}\n${taskDialogCss}\n${palettesCss}\n${customCss}`;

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

/**
 * Personalization options: `value` is stored in Options, the first entry is
 * the default. Exported for the Options fields (index.ts).
 */
export const THEME_FONTS = [
  { value: 'system', label: 'Sistema (la de KanbanFlow)' },
  { value: 'rounded', label: 'Redondeada' },
  { value: 'humanist', label: 'Humanista' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Monoespaciada' },
] as const;

export const THEME_TEXT_SCALES = [
  { value: '100', label: 'Normal' },
  { value: '90', label: 'Pequeño (90 %)' },
  { value: '110', label: 'Grande (110 %)' },
  { value: '125', label: 'Muy grande (125 %)' },
] as const;

export const THEME_RADII = [
  { value: 'round', label: 'Redondeadas' },
  { value: 'square', label: 'Rectas' },
  { value: 'soft', label: 'Suaves' },
  { value: 'extra', label: 'Muy redondeadas' },
] as const;

export const THEME_TINTS = [
  { value: 'palette', label: 'Suave (el del estilo)' },
  { value: 'none', label: 'Sin tinte (tarjeta neutra)' },
  { value: 'medium', label: 'Medio' },
  { value: 'strong', label: 'Intenso' },
] as const;

export const THEME_STRIPES = [
  { value: 'left', label: 'A la izquierda' },
  { value: 'thick', label: 'A la izquierda, gruesa' },
  { value: 'top', label: 'Arriba' },
  { value: 'none', label: 'Sin franja' },
] as const;

export const THEME_SHADOWS = [
  { value: 'soft', label: 'Suaves' },
  { value: 'none', label: 'Sin sombra (planas)' },
  { value: 'strong', label: 'Marcadas' },
] as const;

export const THEME_HEADERS = [
  { value: 'gradient', label: 'Degradado del acento' },
  { value: 'solid', label: 'Color de acento liso' },
] as const;

export const THEME_BACKGROUNDS = [
  { value: 'plain', label: 'Liso (el del estilo)' },
  { value: 'accent', label: 'Tintado con el acento' },
  { value: 'dots', label: 'Puntos' },
  { value: 'grid', label: 'Cuadrícula' },
] as const;

export const THEME_COLUMN_GAPS = [
  { value: 'normal', label: 'Normal' },
  { value: 'narrow', label: 'Estrecha' },
  { value: 'wide', label: 'Amplia' },
] as const;

type Choice<T extends readonly { value: string }[]> = T[number]['value'];

const RADIUS_PX: Record<Choice<typeof THEME_RADII>, [card: number, column: number]> = {
  round: [10, 14],
  square: [3, 5],
  soft: [6, 10],
  extra: [16, 20],
};

const TINT: Record<Exclude<Choice<typeof THEME_TINTS>, 'palette'>, string> = {
  none: '0%',
  medium: '16%',
  strong: '26%',
};

const COLUMN_GAP_PX: Record<Choice<typeof THEME_COLUMN_GAPS>, number> = {
  normal: 12,
  narrow: 6,
  wide: 20,
};

function pick<T extends readonly { value: string }[]>(list: T, value: unknown): Choice<T> {
  return (list.find((o) => o.value === value) ?? list[0]!).value as Choice<T>;
}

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
  font: Choice<typeof THEME_FONTS>;
  textScale: Choice<typeof THEME_TEXT_SCALES>;
  radius: Choice<typeof THEME_RADII>;
  tint: Choice<typeof THEME_TINTS>;
  stripe: Choice<typeof THEME_STRIPES>;
  shadows: Choice<typeof THEME_SHADOWS>;
  header: Choice<typeof THEME_HEADERS>;
  background: Choice<typeof THEME_BACKGROUNDS>;
  columnGap: Choice<typeof THEME_COLUMN_GAPS>;
  animations: boolean;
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
    font: pick(THEME_FONTS, config.font),
    textScale: pick(THEME_TEXT_SCALES, config.textScale),
    radius: pick(THEME_RADII, config.radius),
    tint: pick(THEME_TINTS, config.tint),
    stripe: pick(THEME_STRIPES, config.stripe),
    shadows: pick(THEME_SHADOWS, config.shadows),
    header: pick(THEME_HEADERS, config.header),
    background: pick(THEME_BACKGROUNDS, config.background),
    columnGap: pick(THEME_COLUMN_GAPS, config.columnGap),
    animations: config.animations !== false,
  };
}

/** Attributes set on <html> for the personalization options (custom.css). */
const CUSTOM_ATTRS = [
  'data-okt-font',
  'data-okt-text-scale',
  'data-okt-stripe',
  'data-okt-shadows',
  'data-okt-header',
  'data-okt-bg',
  'data-okt-motion',
] as const;

/** Custom properties set inline on <html> (they beat any palette). */
const CUSTOM_PROPS = [
  '--okt-radius',
  '--okt-column-radius',
  '--okt-tint',
  '--okt-column-gap',
  '--okt-text-scale',
] as const;

function applyCustomization(root: HTMLElement, options: ThemeOptions): void {
  const attr = (name: (typeof CUSTOM_ATTRS)[number], value: string | null) => {
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  };
  attr('data-okt-font', options.font === 'system' ? null : options.font);
  attr('data-okt-text-scale', options.textScale === '100' ? null : '');
  attr('data-okt-stripe', options.stripe === 'left' ? null : options.stripe);
  attr('data-okt-shadows', options.shadows === 'soft' ? null : options.shadows);
  attr('data-okt-header', options.header === 'gradient' ? null : options.header);
  attr('data-okt-bg', options.background === 'plain' ? null : options.background);
  attr('data-okt-motion', options.animations ? null : 'off');

  const [card, column] = RADIUS_PX[options.radius];
  root.style.setProperty('--okt-radius', `${card}px`);
  root.style.setProperty('--okt-column-radius', `${column}px`);
  root.style.setProperty('--okt-column-gap', `${COLUMN_GAP_PX[options.columnGap]}px`);
  if (options.tint === 'palette') root.style.removeProperty('--okt-tint');
  else root.style.setProperty('--okt-tint', TINT[options.tint]);
  root.style.setProperty('--okt-text-scale', String(Number(options.textScale) / 100));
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
  applyCustomization(root, options);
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
    for (const name of CUSTOM_ATTRS) root.removeAttribute(name);
    for (const name of CUSTOM_PROPS) root.style.removeProperty(name);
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
