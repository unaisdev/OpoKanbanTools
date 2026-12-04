import { registerTool } from '@/src/core/registry';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  THEME_PALETTES,
  mountModernTheme,
  parseThemeOptions,
} from './theme';

export const TOOL_ID = 'modern-theme';

/** Palette — Options card icon. */
const paletteIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3.5-4 3.5h-1.6a1.9 1.9 0 0 0-1.4 3.2A1.9 1.9 0 0 1 12 22z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="15.5" cy="8" r="1"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Tema moderno',
  description:
    'Rediseño moderno de KanbanFlow: tarjetas limpias con franja de color, columnas más claras, menús redondeados, modo claro / oscuro y estilos (Sepia, Nord, Solarized, Alto contraste).',
  icon: paletteIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'mode',
      label: 'Apariencia',
      description: 'Sistema sigue el modo claro / oscuro del sistema operativo.',
      type: 'select',
      defaultValue: 'auto',
      options: [
        { value: 'auto', label: 'Sistema' },
        { value: 'light', label: 'Claro' },
        { value: 'dark', label: 'Oscuro' },
      ],
    },
    {
      key: 'palette',
      label: 'Estilo',
      description:
        'Paleta de colores del tema. Cada estilo tiene versión clara y oscura según la Apariencia.',
      type: 'select',
      defaultValue: 'modern',
      options: THEME_PALETTES.map((palette) => ({ ...palette })),
    },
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
      key: 'compact',
      label: 'Tarjetas compactas',
      description: 'Menos espacio entre y dentro de las tarjetas para ver más tareas.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'columnCards',
      label: 'Columnas en tarjetas',
      description:
        'Cada columna como un panel redondeado separado de las demás, al estilo Trello (con swimlanes, una línea fina separa cada una).',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'commentCards',
      label: 'Comentarios en tarjetas',
      description:
        'Cada comentario de la tarea en una tarjeta (autor, fecha y texto juntos); los tuyos marcados con el color de acento.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) => mountModernTheme(parseThemeOptions(config)),
});
