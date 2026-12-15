import type { SettingsField } from '@/src/core/types';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_COLUMN_COLORS,
  DEFAULT_LANE_COLORS,
  THEME_BACKGROUNDS,
  THEME_CARD_PARTS,
  THEME_COLUMN_GAPS,
  THEME_DONE_STYLES,
  THEME_DONE_WIDTHS,
  THEME_FONTS,
  THEME_HEADERS,
  THEME_IMAGE_BLURS,
  THEME_IMAGE_OPACITIES,
  THEME_MODES,
  THEME_PALETTES,
  THEME_RADII,
  THEME_READING,
  THEME_SHADOWS,
  THEME_STRIPES,
  THEME_TEXT_SCALES,
  THEME_TINTS,
} from './options';

const choices = (list: readonly { value: string; label: string }[]) =>
  list.map((o) => ({ value: o.value, label: o.label }));

const select = (
  key: string,
  label: string,
  list: readonly { value: string; label: string }[],
  extra: Partial<SettingsField> = {},
): SettingsField => ({
  key,
  label,
  type: 'select',
  defaultValue: list[0]!.value,
  options: choices(list),
  ...extra,
});

const BASE_SWATCHES = [
  { value: '#ffffff', label: 'Blanco' },
  { value: '#f4f1ea', label: 'Papel' },
  { value: '#eef2f7', label: 'Niebla' },
  { value: '#1e2230', label: 'Noche' },
  { value: '#111111', label: 'Negro' },
];

export const SETTINGS_FIELDS: SettingsField[] = [
  // ── Apariencia ──
  select('mode', 'Apariencia', THEME_MODES, {
    section: 'Apariencia',
    description:
      'Sistema sigue el modo claro / oscuro del sistema operativo. Por horario usa oscuro entre las horas de abajo.',
  }),
  {
    key: 'darkFrom',
    label: 'Oscuro desde',
    description: 'Con «Por horario». Formato HH:MM.',
    type: 'text',
    placeholder: '20:00',
    defaultValue: '20:00',
  },
  {
    key: 'darkTo',
    label: 'Oscuro hasta',
    type: 'text',
    placeholder: '08:00',
    defaultValue: '08:00',
  },
  {
    key: 'quickToggle',
    label: 'Botón claro / oscuro en la cabecera',
    description: 'Junto a los iconos del tablero: Sistema → Claro → Oscuro. Guarda la elección aquí.',
    type: 'boolean',
    defaultValue: true,
  },
  select('palette', 'Estilo', THEME_PALETTES, {
    description:
      'Paleta de colores del tema. Cada estilo tiene versión clara y oscura según la Apariencia; «Personalizado» usa los colores de abajo.',
  }),
  {
    key: 'accent',
    label: 'Color de acento',
    description:
      'Elige un color predefinido o cualquiera con el selector. Se usa en la cabecera, la tarea con el timer, la selección, los botones de añadir y los menús.',
    type: 'color',
    defaultValue: DEFAULT_ACCENT,
    options: ACCENT_PRESETS.map((preset) => ({ ...preset })),
  },
  {
    key: 'boardThemes',
    label: 'Tema por tablero',
    description:
      'Una línea por tablero: «nombre o id | estilo | #acento» (estilo y acento opcionales). Ej.: «[DEV] Squads | nord | #14b8a6».',
    type: 'textarea',
    placeholder: '[DEV] Squads | nord | #14b8a6\nMarketing | sepia',
    defaultValue: '',
  },

  // ── Estilo personalizado ──
  {
    key: 'customBg',
    label: 'Fondo',
    section: 'Estilo personalizado',
    description: 'Con el estilo «Personalizado». Si el fondo es oscuro, el tema se pone en modo oscuro.',
    type: 'color',
    defaultValue: '#f4f1ea',
    options: BASE_SWATCHES,
  },
  {
    key: 'customCard',
    label: 'Tarjetas y paneles',
    type: 'color',
    defaultValue: '#ffffff',
    options: [
      { value: '#ffffff', label: 'Blanco' },
      { value: '#fffdf7', label: 'Marfil' },
      { value: '#f8fafc', label: 'Hielo' },
      { value: '#2a2f3d', label: 'Pizarra' },
      { value: '#1b1b1b', label: 'Carbón' },
    ],
  },
  {
    key: 'customText',
    label: 'Texto',
    type: 'color',
    defaultValue: '#1f2328',
    options: [
      { value: '#1f2328', label: 'Tinta' },
      { value: '#3b2f25', label: 'Sepia' },
      { value: '#e6e9ef', label: 'Claro' },
      { value: '#f5f5f5', label: 'Blanco' },
    ],
  },

  // ── Tarjetas ──
  select('font', 'Fuente', THEME_FONTS, {
    section: 'Tarjetas y texto',
    description:
      'Tipo de letra de todo KanbanFlow (el código sigue en monoespaciada). Son fuentes instaladas en el equipo: cada opción prueba varias en orden y usa la primera que encuentre. La vista previa de abajo muestra cuál sale en este equipo.',
  }),
  {
    key: 'customFont',
    label: 'Otra fuente instalada',
    description:
      'Con «Otra fuente instalada»: el nombre de la fuente tal como aparece en el sistema (Catálogo tipográfico en macOS). Varias separadas por comas: se usa la primera que exista.',
    type: 'text',
    placeholder: 'Inter, Fira Sans',
    defaultValue: '',
  },
  select('textScale', 'Tamaño del texto', THEME_TEXT_SCALES, {
    description: 'Nombre, etiquetas y datos de las tarjetas, y cabeceras de columna.',
  }),
  select('radius', 'Esquinas', THEME_RADII, {
    description: 'Redondeo de las tarjetas y de las columnas.',
  }),
  select('tint', 'Color de la tarea en la tarjeta', THEME_TINTS, {
    description: 'Cuánto tiñe el color de la tarea el fondo de su tarjeta.',
  }),
  select('stripe', 'Franja de color', THEME_STRIPES, {
    description: 'Dónde se dibuja el color de la tarea en la tarjeta.',
  }),
  select('shadows', 'Sombras de las tarjetas', THEME_SHADOWS),
  {
    key: 'compact',
    label: 'Tarjetas compactas',
    description: 'Menos espacio entre y dentro de las tarjetas para ver más tareas.',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'hideOnCards',
    label: 'Ocultar en las tarjetas',
    description: 'Partes de la tarjeta que no quieres ver en el tablero (siguen en la tarea abierta).',
    type: 'checklist',
    defaultValue: [],
    options: choices(THEME_CARD_PARTS),
  },
  {
    key: 'taskColors',
    label: 'Colores de tarea propios',
    description:
      'Cambia el tono de los colores de KanbanFlow: una línea por color, «color = #hex» (en inglés o español: yellow / amarillo, orange / naranja, red / rojo, magenta / rosa, purple / morado, blue / azul, cyan / cian, green / verde, brown / marrón, white / blanco).',
    type: 'textarea',
    placeholder: 'amarillo = #facc15\nazul = #2563eb',
    defaultValue: '',
  },
  {
    key: 'patterns',
    label: 'Modo daltónico: patrones en la franja',
    description:
      'Cada color de tarea lleva su trama en la franja (rayas, puntos, cuadros…), así se distinguen sin depender del color. Verde y blanco quedan lisos.',
    type: 'boolean',
    defaultValue: false,
  },

  // ── Tablero ──
  select('header', 'Cabecera', THEME_HEADERS, {
    section: 'Tablero',
    description: 'Fondo de la barra superior de KanbanFlow.',
  }),
  select('background', 'Fondo del tablero', THEME_BACKGROUNDS, {
    description: 'Con una imagen de fondo (abajo), la imagen va encima de este fondo.',
  }),
  select('bgImageOpacity', 'Opacidad de la imagen de fondo', THEME_IMAGE_OPACITIES),
  select('bgImageBlur', 'Desenfoque de la imagen de fondo', THEME_IMAGE_BLURS),
  {
    key: 'columnCards',
    label: 'Columnas en tarjetas',
    description:
      'Cada columna como un panel redondeado separado de las demás, al estilo Trello (con swimlanes, una línea fina separa cada una).',
    type: 'boolean',
    defaultValue: true,
  },
  select('columnGap', 'Separación entre columnas', THEME_COLUMN_GAPS, {
    description: 'Con «Columnas en tarjetas».',
  }),
  {
    key: 'columnColors',
    label: 'Color por columna',
    description: 'Barra de color en la cabecera de cada columna y un tinte suave en sus celdas.',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'columnColorMap',
    label: 'Colores de las columnas',
    description: 'Una línea por columna: «nombre = #hex».',
    type: 'textarea',
    placeholder: DEFAULT_COLUMN_COLORS,
    defaultValue: DEFAULT_COLUMN_COLORS,
  },
  {
    key: 'laneColors',
    label: 'Color por swimlane',
    description: 'Banda de color en el nombre de la swimlane y un fondo suave en su fila.',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'laneColorMap',
    label: 'Colores de las swimlanes',
    description: 'Una línea por swimlane: «nombre = #hex».',
    type: 'textarea',
    placeholder: DEFAULT_LANE_COLORS,
    defaultValue: DEFAULT_LANE_COLORS,
  },
  {
    key: 'doneColumns',
    label: 'Columnas terminadas',
    description: 'Nombres separados por comas, para las dos opciones de abajo.',
    type: 'text',
    placeholder: 'Done',
    defaultValue: 'Done',
  },
  select('doneStyle', 'Tarjetas terminadas', THEME_DONE_STYLES, {
    description: 'Al pasar el ratón por encima recuperan su aspecto normal.',
  }),
  select('doneWidth', 'Ancho de las columnas terminadas', THEME_DONE_WIDTHS, {
    description: 'El resto de columnas se reparte el espacio que dejan.',
  }),

  // ── Tarea abierta ──
  {
    key: 'commentCards',
    label: 'Comentarios en tarjetas',
    section: 'Tarea abierta',
    description:
      'Cada comentario de la tarea en una tarjeta (autor, fecha y texto juntos); los tuyos marcados con el color de acento.',
    type: 'boolean',
    defaultValue: true,
  },
  select('reading', 'Lectura de la descripción', THEME_READING, {
    description: 'Texto más grande, más interlineado y líneas de 72 caracteres como máximo.',
  }),

  // ── Otros ──
  {
    key: 'presentation',
    label: 'Modo presentación',
    section: 'Otros',
    description:
      'Botón en la cabecera y atajo Alt+Mayús+P: texto grande, sin cabeceras ni barras y más contraste, para proyectar el tablero. Esc para salir.',
    type: 'boolean',
    defaultValue: true,
  },
  {
    key: 'animations',
    label: 'Animaciones',
    description:
      'Transiciones y animaciones de la página (también las de las demás herramientas). Desactívalas si prefieres menos movimiento.',
    type: 'boolean',
    defaultValue: true,
  },
];

/** Config keys of the theme: the fields plus the background image. */
export const THEME_CONFIG_KEYS = [...SETTINGS_FIELDS.map((f) => f.key), 'bgImage'];
