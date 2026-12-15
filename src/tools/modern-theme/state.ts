import { accentStrong, luminance } from '@/src/core/color';
import {
  FONT_STACKS,
  boardThemeFor,
  inDarkHours,
  normalizeName,
  type ThemeOptions,
  type ThemePalette,
} from './options';

/**
 * What the theme puts on <html> for some options: attributes, inline custom
 * properties and generated CSS. Pure, so the board (theme.ts) and the Options
 * preview render the same thing.
 */

export type ThemeContext = {
  systemDark: boolean;
  /** Minutes after midnight, for the `schedule` mode. */
  minute: number;
  board: { id: string; name: string };
};

export type ThemeState = {
  mode: 'light' | 'dark';
  palette: ThemePalette;
  accent: string;
  /** Attributes on <html>; null removes it. */
  attrs: Record<string, string | null>;
  /** Inline custom properties on <html>; null removes it. */
  props: Record<string, string | null>;
  /** Generated rules (task colors, background image). */
  css: string;
};

/** Every attribute the theme may set on <html> (for cleanup). */
export const THEME_ATTRS = [
  'data-okt-theme-mode',
  'data-okt-density',
  'data-okt-palette',
  'data-okt-columns',
  'data-okt-font',
  'data-okt-text-scale',
  'data-okt-stripe',
  'data-okt-shadows',
  'data-okt-header',
  'data-okt-bg',
  'data-okt-bgimg',
  'data-okt-motion',
  'data-okt-patterns',
  'data-okt-hide',
  'data-okt-reading',
  'data-okt-done',
  'data-okt-done-width',
] as const;

/** Tokens of the `custom` palette, derived from three colors. */
const CUSTOM_TOKENS = [
  '--okt-bg',
  '--okt-surface',
  '--okt-surface-2',
  '--okt-card',
  '--okt-panel',
  '--okt-text',
  '--okt-text-2',
  '--okt-text-3',
  '--okt-line',
  '--okt-hairline',
  '--okt-chip',
  '--okt-chip-text',
  '--okt-timer-bg',
] as const;

/** Every inline property the theme may set on <html> (for cleanup). */
export const THEME_PROPS = [
  '--okt-accent',
  '--okt-accent-strong',
  '--okt-radius',
  '--okt-column-radius',
  '--okt-tint',
  '--okt-column-gap',
  '--okt-text-scale',
  '--okt-bgimg-opacity',
  '--okt-bgimg-blur',
  '--okt-font',
  ...CUSTOM_TOKENS,
] as const;

const RADIUS_PX: Record<ThemeOptions['radius'], [card: number, column: number]> = {
  round: [10, 14],
  square: [3, 5],
  soft: [6, 10],
  extra: [16, 20],
};

const TINT: Record<ThemeOptions['tint'], string | null> = {
  palette: null,
  none: '0%',
  medium: '16%',
  strong: '26%',
};

const COLUMN_GAP_PX: Record<ThemeOptions['columnGap'], number> = {
  normal: 12,
  narrow: 6,
  wide: 20,
};

const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;

function customTokens(o: ThemeOptions, dark: boolean): Record<string, string> {
  const { customBg: bg, customCard: card, customText: text } = o;
  return {
    '--okt-bg': bg,
    '--okt-surface': mix(card, 70, bg),
    '--okt-surface-2': mix(card, 35, bg),
    '--okt-card': card,
    '--okt-panel': mix(card, 55, bg),
    '--okt-text': text,
    '--okt-text-2': mix(text, 82, card),
    '--okt-text-3': mix(text, 58, card),
    '--okt-line': mix(text, 14, card),
    '--okt-hairline': mix(text, 8, 'transparent'),
    '--okt-chip': mix(text, 8, 'transparent'),
    '--okt-chip-text': mix(text, 82, card),
    '--okt-timer-bg': dark ? mix(text, 12, bg) : mix(text, 90, bg),
  };
}

/** CSS-safe `url("…")` for a `data:` URL. */
const cssUrl = (url: string) => `url("${url.replace(/["\\\n]/g, '')}")`;

export function themeState(o: ThemeOptions, ctx: ThemeContext): ThemeState {
  const boardTheme = boardThemeFor(o, ctx.board);
  const palette = boardTheme?.palette ?? o.palette;
  const accent = boardTheme?.accent ?? o.accent;

  const dark =
    palette === 'custom'
      ? luminance(o.customBg) < 0.3
      : o.mode === 'dark' ||
        (o.mode === 'auto' && ctx.systemDark) ||
        (o.mode === 'schedule' && inDarkHours(o, ctx.minute));

  const [cardRadius, columnRadius] = RADIUS_PX[o.radius];
  const props: Record<string, string | null> = {
    '--okt-accent': accent,
    '--okt-accent-strong': accentStrong(accent),
    '--okt-radius': `${cardRadius}px`,
    '--okt-column-radius': `${columnRadius}px`,
    '--okt-tint': TINT[o.tint],
    '--okt-column-gap': `${COLUMN_GAP_PX[o.columnGap]}px`,
    '--okt-text-scale': String(Number(o.textScale) / 100),
    '--okt-bgimg-opacity': o.bgImage ? String(Number(o.bgImageOpacity) / 100) : null,
    '--okt-bgimg-blur': o.bgImage ? `${o.bgImageBlur}px` : null,
    '--okt-font': o.font === 'custom' ? o.customFont : (FONT_STACKS[o.font] ?? null),
  };
  const custom = palette === 'custom' ? customTokens(o, dark) : null;
  for (const token of CUSTOM_TOKENS) props[token] = custom?.[token] ?? null;

  const attrs: Record<string, string | null> = {
    'data-okt-theme-mode': dark ? 'dark' : 'light',
    'data-okt-density': o.compact ? 'compact' : 'comfortable',
    'data-okt-palette': palette,
    'data-okt-columns': o.columnCards ? 'cards' : null,
    'data-okt-font':
      o.font === 'system' || (o.font === 'custom' && !o.customFont) ? null : o.font,
    'data-okt-text-scale': o.textScale === '100' ? null : '',
    'data-okt-stripe': o.stripe === 'left' ? null : o.stripe,
    'data-okt-shadows': o.shadows === 'soft' ? null : o.shadows,
    'data-okt-header': o.header === 'gradient' ? null : o.header,
    'data-okt-bg': o.background === 'plain' ? null : o.background,
    'data-okt-bgimg': o.bgImage ? '' : null,
    'data-okt-motion': o.animations ? null : 'off',
    'data-okt-patterns': o.patterns ? '' : null,
    'data-okt-hide': o.hideOnCards.length ? o.hideOnCards.join(' ') : null,
    'data-okt-reading': o.reading === 'default' ? null : o.reading,
    'data-okt-done': o.doneStyle === 'normal' ? null : o.doneStyle,
    'data-okt-done-width': o.doneWidth === 'normal' ? null : o.doneWidth,
  };

  const rules: string[] = [];
  for (const [color, hex] of Object.entries(o.taskColors)) {
    rules.push(`html.okt-theme.okt-theme .taskBorderColor-${color} { --okt-task: ${hex}; }`);
  }
  if (o.bgImage) {
    rules.push(`html.okt-theme[data-okt-bgimg] { --okt-bgimg: ${cssUrl(o.bgImage)}; }`);
  }

  return { mode: dark ? 'dark' : 'light', palette, accent, attrs, props, css: rules.join('\n') };
}

/** One column of the board: KanbanFlow id (`data-columnid`) and name. */
export type ColumnInfo = { id: string; name: string };

/**
 * Rules for the column options: color per column (top bar on the header and
 * a light tint on its cells) and the done columns (marker attribute, width).
 */
export function columnCss(o: ThemeOptions, columns: ColumnInfo[]): string {
  const rules: string[] = [];
  for (const { id, name } of columns) {
    const key = normalizeName(name);
    const sel = `[data-columnid="${CSS.escape(id)}"]`;
    const color = o.columnColors.get(key);
    if (color) {
      rules.push(
        `html.okt-theme th.columnHeader${sel} { box-shadow: inset 0 3px 0 ${color} !important; }`,
        `html.okt-theme td.board-taskListCell${sel} { background-color: color-mix(in srgb, ${color} 6%, var(--okt-column-bg, var(--okt-surface-2))) !important; }`,
      );
    }
    if (o.doneColumns.has(key)) {
      rules.push(`html.okt-theme ${sel} { --okt-done-col: 1; }`);
      if (o.doneStyle !== 'normal') {
        rules.push(`html.okt-theme[data-okt-done] td.board-taskListCell${sel} .task:not(:hover) { opacity: var(--okt-done-opacity); filter: var(--okt-done-filter); }`);
      }
      if (o.doneWidth !== 'normal') {
        rules.push(`html.okt-theme[data-okt-done-width] th.columnHeader${sel} { width: var(--okt-done-width); }`);
      }
    }
  }
  return rules.join('\n');
}
