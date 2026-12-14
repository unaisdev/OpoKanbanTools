import { accentStrong, normalizeHex } from '@/src/core/color';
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
  return { mode, palette, accent, compact: config.compact === true };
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
  // Inline on <html> so they win over the stylesheet defaults. The strong
  // variant is darkened until white text on it stays readable (header, timer).
  root.style.setProperty('--okt-accent', options.accent);
  root.style.setProperty('--okt-accent-strong', accentStrong(options.accent));
  applyMode();

  if (options.mode === 'auto') media.addEventListener('change', applyMode);

  return () => {
    media.removeEventListener('change', applyMode);
    style.remove();
    root.classList.remove(ROOT_CLASS);
    root.style.removeProperty('--okt-accent');
    root.style.removeProperty('--okt-accent-strong');
    delete root.dataset.oktThemeMode;
    delete root.dataset.oktDensity;
    delete root.dataset.oktPalette;
  };
}
