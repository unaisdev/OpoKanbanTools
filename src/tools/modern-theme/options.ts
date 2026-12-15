import { normalizeHex } from '@/src/core/color';

/**
 * Tema moderno: option lists, types and parsing. Pure (no DOM), shared by the
 * board (theme.ts), the Options fields (index.ts) and the Options preview.
 * In every list the first entry is the default.
 */

export const THEME_MODES = [
  { value: 'auto', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'schedule', label: 'Por horario (oscuro en las horas de abajo)' },
] as const;

/** Style palettes; each has a light and a dark variant (see palettes.css). */
export const THEME_PALETTES = [
  { value: 'modern', label: 'Moderno' },
  { value: 'sepia', label: 'Sepia — tonos cálidos tipo papel' },
  { value: 'nord', label: 'Nord — azules fríos' },
  { value: 'solarized', label: 'Solarized' },
  { value: 'contrast', label: 'Alto contraste — accesibilidad' },
  { value: 'trello', label: 'Trello — tablero azul, listas grises y tarjetas blancas' },
  { value: 'catppuccin', label: 'Catppuccin — pasteles suaves' },
  { value: 'dracula', label: 'Dracula — morados nocturnos (claro: Alucard)' },
  { value: 'gruvbox', label: 'Gruvbox — retro cálido' },
  { value: 'forest', label: 'Bosque — verdes suaves' },
  { value: 'custom', label: 'Personalizado (colores de «Estilo personalizado»)' },
] as const;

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

/**
 * Font stacks of fonts installed with macOS, Windows or Linux (KanbanFlow's
 * CSP blocks web fonts): each lists several families, the first one found
 * is used. The stacks are in FONT_STACKS.
 */
export const THEME_FONTS = [
  { value: 'system', label: 'Sistema (la de KanbanFlow)' },
  { value: 'neogrotesque', label: 'Neogrotesca — Helvetica Neue, Inter, Roboto, Arial' },
  { value: 'humanist', label: 'Humanista — Seravek, Gill Sans, Calibri, Ubuntu' },
  { value: 'geometric', label: 'Geométrica — Avenir, Montserrat, Century Gothic' },
  { value: 'classical', label: 'Clásica — Optima, Candara' },
  { value: 'rounded', label: 'Redondeada — SF Pro Rounded, Nunito' },
  { value: 'legible', label: 'Muy legible — Atkinson Hyperlegible, Verdana, Tahoma' },
  { value: 'condensed', label: 'Condensada — DIN, Bahnschrift, Avenir Next Condensed (cabe más texto)' },
  { value: 'serif', label: 'Serif — New York, Iowan, Georgia' },
  { value: 'transitional', label: 'Serif de lectura — Charter, Sitka, Cambria' },
  { value: 'oldstyle', label: 'Serif antigua — Palatino, Book Antiqua' },
  { value: 'didone', label: 'Didona — Didot, Bodoni (elegante, mejor en grande)' },
  { value: 'slab', label: 'Slab — Rockwell, Roboto Slab, American Typewriter' },
  { value: 'mono', label: 'Monoespaciada — SF Mono, JetBrains Mono, Consolas' },
  { value: 'typewriter', label: 'Máquina de escribir — Courier' },
  { value: 'handwritten', label: 'Manuscrita — Bradley Hand, Segoe Print' },
  { value: 'custom', label: 'Otra fuente instalada (escribe su nombre abajo)' },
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

export const THEME_IMAGE_OPACITIES = [
  { value: '35', label: 'Suave (35 %)' },
  { value: '15', label: 'Muy suave (15 %)' },
  { value: '60', label: 'Media (60 %)' },
  { value: '100', label: 'Entera' },
] as const;

export const THEME_IMAGE_BLURS = [
  { value: '0', label: 'Sin desenfoque' },
  { value: '4', label: 'Ligero' },
  { value: '12', label: 'Fuerte' },
] as const;

export const THEME_COLUMN_GAPS = [
  { value: 'normal', label: 'Normal' },
  { value: 'narrow', label: 'Estrecha' },
  { value: 'wide', label: 'Amplia' },
] as const;

export const THEME_DONE_STYLES = [
  { value: 'normal', label: 'Como las demás' },
  { value: 'dim', label: 'Atenuadas' },
  { value: 'gray', label: 'En gris' },
] as const;

export const THEME_DONE_WIDTHS = [
  { value: 'normal', label: 'Como las demás' },
  { value: 'narrow', label: 'Estrecha (240 px)' },
  { value: 'xnarrow', label: 'Muy estrecha (180 px)' },
] as const;

export const THEME_CARD_PARTS = [
  { value: 'icons', label: 'Iconos (descripción, comentarios, tiempo…)' },
  { value: 'time', label: 'Tiempo gastado / estimado' },
  { value: 'avatars', label: 'Avatares' },
  { value: 'labels', label: 'Etiquetas' },
  { value: 'subtasks', label: 'Subtareas' },
  { value: 'addedToColumn', label: '«Added to column»' },
  { value: 'createdDate', label: 'Fecha de creación' },
  { value: 'dueDates', label: 'Fechas de vencimiento' },
  { value: 'customFields', label: 'Campos personalizados' },
] as const;

export const THEME_READING = [
  { value: 'default', label: 'Como KanbanFlow' },
  { value: 'comfortable', label: 'Cómoda (más grande, más interlineado, líneas más cortas)' },
  { value: 'serif', label: 'Cómoda con fuente serif' },
] as const;

/** KanbanFlow task colors (`taskBorderColor-<name>`) and Spanish aliases. */
export const TASK_COLORS = [
  'white',
  'yellow',
  'orange',
  'red',
  'magenta',
  'purple',
  'blue',
  'cyan',
  'green',
  'brown',
] as const;

export type TaskColor = (typeof TASK_COLORS)[number];

const TASK_COLOR_ALIASES: Record<string, TaskColor> = {
  blanco: 'white',
  amarillo: 'yellow',
  naranja: 'orange',
  rojo: 'red',
  rosa: 'magenta',
  morado: 'purple',
  violeta: 'purple',
  lila: 'purple',
  azul: 'blue',
  cian: 'cyan',
  turquesa: 'cyan',
  verde: 'green',
  marron: 'brown',
};

export const DEFAULT_COLUMN_COLORS = [
  'Sprint = #94a3b8',
  'In progress = #3b82f6',
  'Review = #8b5cf6',
  'Review Fail = #ef4444',
  'Done = #22c55e',
].join('\n');

export const DEFAULT_LANE_COLORS = 'Fuegos = #ef4444';

/** CSS font-family stack of each font option (after modernfontstacks.com). */
export const FONT_STACKS: Record<string, string> = {
  neogrotesque:
    "'Inter', 'Helvetica Neue', 'Roboto', 'Arial Nova', 'Nimbus Sans', 'Arial', sans-serif",
  humanist:
    "'Seravek', 'Gill Sans Nova', 'Ubuntu', 'Calibri', 'DejaVu Sans', source-sans-pro, sans-serif",
  geometric:
    "'Avenir Next', 'Avenir', 'Montserrat', 'Century Gothic', 'Corbel', 'URW Gothic', source-sans-pro, sans-serif",
  classical:
    "'Optima', 'Candara', 'Noto Sans', source-sans-pro, sans-serif",
  rounded:
    "ui-rounded, 'SF Pro Rounded', 'Hiragino Maru Gothic ProN', 'Quicksand', 'Comfortaa', 'Manjari', 'Nunito', 'Varela Round', 'Arial Rounded MT', 'Arial Rounded MT Bold', 'Calibri', source-sans-pro, sans-serif",
  legible:
    "'Atkinson Hyperlegible', 'Atkinson Hyperlegible Next', 'Verdana', 'Tahoma', 'DejaVu Sans', sans-serif",
  condensed:
    "'DIN Alternate', 'Bahnschrift', 'DIN Condensed', 'Avenir Next Condensed', 'Roboto Condensed', 'Franklin Gothic Medium', 'Nimbus Sans Narrow', sans-serif-condensed, 'Arial Narrow', sans-serif",
  serif:
    "ui-serif, 'Iowan Old Style', 'Charter', 'Georgia', 'Cambria', serif",
  transitional:
    "'Charter', 'Bitstream Charter', 'Sitka Text', 'Cambria', 'Source Serif Pro', serif",
  oldstyle:
    "'Palatino', 'Palatino Linotype', 'Book Antiqua', 'URW Palladio L', 'P052', 'Iowan Old Style', serif",
  didone:
    "'Didot', 'Bodoni 72', 'Bodoni MT', 'Noto Serif Display', 'URW Palladio L', 'P052', 'Sylfaen', serif",
  slab:
    "'Rockwell', 'Rockwell Nova', 'Roboto Slab', 'American Typewriter', 'DejaVu Serif', 'Sitka Small', serif",
  mono:
    "ui-monospace, 'SF Mono', 'JetBrains Mono', 'Cascadia Code', 'Menlo', 'Consolas', 'DejaVu Sans Mono', monospace",
  typewriter:
    "'Courier Prime', 'Courier New', 'Courier', 'Nimbus Mono PS', monospace",
  handwritten:
    "'Bradley Hand', 'Segoe Print', 'Chalkboard SE', 'Comic Neue', 'Chilanka', 'Comic Sans MS', cursive",
};

type Choice<T extends readonly { value: string }[]> = T[number]['value'];

export type ThemeMode = Choice<typeof THEME_MODES>;
export type ThemePalette = Choice<typeof THEME_PALETTES>;

export type BoardTheme = {
  /** Board id or name, normalized (see `normalizeName`). */
  match: string;
  palette: ThemePalette | null;
  accent: string | null;
};

export type ThemeOptions = {
  mode: ThemeMode;
  /** Minutes after midnight for the `schedule` mode. */
  darkFrom: number;
  darkTo: number;
  palette: ThemePalette;
  /** Hex colors of the `custom` palette. */
  customBg: string;
  customCard: string;
  customText: string;
  /** Hex color, e.g. `#6366f1`. */
  accent: string;
  boardThemes: BoardTheme[];
  compact: boolean;
  /** Task comments as cards (whole comment in one card, own ones marked). */
  commentCards: boolean;
  /** Board columns as rounded panels with gaps between them (Trello-like). */
  columnCards: boolean;
  font: Choice<typeof THEME_FONTS>;
  /** CSS font-family list for the `custom` font, or null. */
  customFont: string | null;
  textScale: Choice<typeof THEME_TEXT_SCALES>;
  radius: Choice<typeof THEME_RADII>;
  tint: Choice<typeof THEME_TINTS>;
  stripe: Choice<typeof THEME_STRIPES>;
  shadows: Choice<typeof THEME_SHADOWS>;
  header: Choice<typeof THEME_HEADERS>;
  background: Choice<typeof THEME_BACKGROUNDS>;
  /** `data:` URL of the background image, or null. */
  bgImage: string | null;
  bgImageOpacity: Choice<typeof THEME_IMAGE_OPACITIES>;
  bgImageBlur: Choice<typeof THEME_IMAGE_BLURS>;
  columnGap: Choice<typeof THEME_COLUMN_GAPS>;
  /** Column name (normalized) → hex; empty when the option is off. */
  columnColors: Map<string, string>;
  /** Swimlane name (normalized) → hex; empty when the option is off. */
  laneColors: Map<string, string>;
  /** Column names (normalized) treated as done. */
  doneColumns: Set<string>;
  doneStyle: Choice<typeof THEME_DONE_STYLES>;
  doneWidth: Choice<typeof THEME_DONE_WIDTHS>;
  hideOnCards: Choice<typeof THEME_CARD_PARTS>[];
  /** Task color → hex, only the overridden ones. */
  taskColors: Partial<Record<TaskColor, string>>;
  /** Patterns on the color stripe (color-blind friendly). */
  patterns: boolean;
  reading: Choice<typeof THEME_READING>;
  animations: boolean;
  /** Light / dark button in the board header. */
  quickToggle: boolean;
  /** Presentation mode: header button and Alt+Shift+P. */
  presentation: boolean;
};

/** Accent names stored by the first version of the tool (select field). */
const LEGACY_ACCENTS: Record<string, string> = {
  indigo: '#6366f1',
  blue: '#3b82f6',
  teal: '#14b8a6',
  violet: '#8b5cf6',
  rose: '#f43f5e',
  orange: '#f97316',
};

/** Case-, accent- and space-insensitive key for column / board names. */
export function normalizeName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function pick<T extends readonly { value: string }[]>(list: T, value: unknown): Choice<T> {
  return (list.find((o) => o.value === value) ?? list[0]!).value as Choice<T>;
}

/** `HH:MM` (or `H`) → minutes after midnight, or `fallback`. */
export function parseClock(value: unknown, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const m = value.trim().match(/^(\d{1,2})(?:[:.h](\d{2}))?$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? h * 60 + min : fallback;
}

/**
 * `name = #hex` pairs, one per line or separated by commas (`=`, `:` or `|`).
 * Lines without a valid color are skipped.
 */
export function parseColorMap(value: unknown): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof value !== 'string') return out;
  for (const raw of value.split(/[\n,;]/)) {
    const m = raw.match(/^\s*(.+?)\s*[=:|]\s*(#?[0-9a-f]{3,6})\s*$/i);
    const hex = m ? normalizeHex(m[2]) : null;
    if (m?.[1] && hex) out.set(normalizeName(m[1]), hex);
  }
  return out;
}

/** `board | style | #accent` lines (style and accent optional). */
export function parseBoardThemes(value: unknown): BoardTheme[] {
  if (typeof value !== 'string') return [];
  const out: BoardTheme[] = [];
  for (const line of value.split('\n')) {
    const parts = line.split('|').map((p) => p.trim());
    if (!parts[0]) continue;
    let palette: ThemePalette | null = null;
    let accent: string | null = null;
    for (const part of parts.slice(1)) {
      const hex = normalizeHex(part);
      if (hex) {
        accent = hex;
        continue;
      }
      const key = normalizeName(part);
      const found = THEME_PALETTES.find(
        (p) => p.value === key || normalizeName(p.label).startsWith(key),
      );
      if (found && key) palette = found.value;
    }
    if (palette || accent) out.push({ match: normalizeName(parts[0]), palette, accent });
  }
  return out;
}

/** `color = #hex` lines, color in English (KanbanFlow) or Spanish. */
export function parseTaskColors(value: unknown): Partial<Record<TaskColor, string>> {
  const out: Partial<Record<TaskColor, string>> = {};
  for (const [name, hex] of parseColorMap(value)) {
    const color = (TASK_COLORS as readonly string[]).includes(name)
      ? (name as TaskColor)
      : TASK_COLOR_ALIASES[name];
    if (color) out[color] = hex;
  }
  return out;
}

/**
 * «Name, Other name» typed in Options → a safe CSS font-family list with a
 * sans-serif fallback, or null. Only letters, digits, spaces, `-`, `_` and
 * `.` are kept in each name (no quotes or CSS syntax can get through).
 */
export function parseFontList(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const names = value
    .split(',')
    .map((name) => name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 6);
  if (!names.length) return null;
  return `${names.map((name) => `'${name}'`).join(', ')}, system-ui, sans-serif`;
}

const hexOr = (value: unknown, fallback: string): string => normalizeHex(value) ?? fallback;

export function parseThemeOptions(config: Record<string, unknown>): ThemeOptions {
  const accent =
    normalizeHex(config.accent) ??
    (typeof config.accent === 'string' ? LEGACY_ACCENTS[config.accent] : null) ??
    DEFAULT_ACCENT;
  const parts = Array.isArray(config.hideOnCards) ? config.hideOnCards : [];
  return {
    mode: pick(THEME_MODES, config.mode),
    darkFrom: parseClock(config.darkFrom, 20 * 60),
    darkTo: parseClock(config.darkTo, 8 * 60),
    palette: pick(THEME_PALETTES, config.palette),
    customBg: hexOr(config.customBg, '#f4f1ea'),
    customCard: hexOr(config.customCard, '#ffffff'),
    customText: hexOr(config.customText, '#1f2328'),
    accent,
    boardThemes: parseBoardThemes(config.boardThemes),
    compact: config.compact === true,
    commentCards: config.commentCards !== false,
    columnCards: config.columnCards !== false,
    font: pick(THEME_FONTS, config.font),
    customFont: parseFontList(config.customFont),
    textScale: pick(THEME_TEXT_SCALES, config.textScale),
    radius: pick(THEME_RADII, config.radius),
    tint: pick(THEME_TINTS, config.tint),
    stripe: pick(THEME_STRIPES, config.stripe),
    shadows: pick(THEME_SHADOWS, config.shadows),
    header: pick(THEME_HEADERS, config.header),
    background: pick(THEME_BACKGROUNDS, config.background),
    bgImage:
      typeof config.bgImage === 'string' && config.bgImage.startsWith('data:image/')
        ? config.bgImage
        : null,
    bgImageOpacity: pick(THEME_IMAGE_OPACITIES, config.bgImageOpacity),
    bgImageBlur: pick(THEME_IMAGE_BLURS, config.bgImageBlur),
    columnGap: pick(THEME_COLUMN_GAPS, config.columnGap),
    columnColors:
      config.columnColors === true ? parseColorMap(config.columnColorMap ?? DEFAULT_COLUMN_COLORS) : new Map(),
    laneColors:
      config.laneColors === true ? parseColorMap(config.laneColorMap ?? DEFAULT_LANE_COLORS) : new Map(),
    doneColumns: new Set(
      String(config.doneColumns ?? 'Done')
        .split(',')
        .map(normalizeName)
        .filter(Boolean),
    ),
    doneStyle: pick(THEME_DONE_STYLES, config.doneStyle),
    doneWidth: pick(THEME_DONE_WIDTHS, config.doneWidth),
    hideOnCards: THEME_CARD_PARTS.map((p) => p.value).filter((v) => parts.includes(v)),
    taskColors: parseTaskColors(config.taskColors),
    patterns: config.patterns === true,
    reading: pick(THEME_READING, config.reading),
    animations: config.animations !== false,
    quickToggle: config.quickToggle !== false,
    presentation: config.presentation !== false,
  };
}

/** The board's own theme line, matched by board id or name. */
export function boardThemeFor(
  options: ThemeOptions,
  board: { id: string; name: string },
): BoardTheme | null {
  const id = normalizeName(board.id);
  const name = normalizeName(board.name);
  return options.boardThemes.find((t) => t.match === id || (name && t.match === name)) ?? null;
}

/** Whether `minute` (after midnight) falls in the dark stretch (may wrap midnight). */
export function inDarkHours(options: ThemeOptions, minute: number): boolean {
  const { darkFrom: from, darkTo: to } = options;
  if (from === to) return false;
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}
