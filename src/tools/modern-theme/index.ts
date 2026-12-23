import { createElement } from 'react';
import { sendMessage } from '@/src/core/messaging';
import { registerTool } from '@/src/core/registry';
import { SETTINGS_FIELDS } from './fields';
import { ThemeSettingsExtra } from './settingsExtra';
import { mountModernTheme, parseThemeOptions } from './theme';

export const TOOL_ID = 'modern-theme';

/** Palette — Options card icon. */
const paletteIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3.5-4 3.5h-1.6a1.9 1.9 0 0 0-1.4 3.2A1.9 1.9 0 0 1 12 22z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="15.5" cy="8" r="1"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Tema moderno',
  description:
    'Rediseño moderno de KanbanFlow: tarjetas limpias con franja de color, columnas más claras, menús redondeados, modo claro / oscuro (también por horario y con botón en la cabecera) y estilos (Sepia, Nord, Solarized, Alto contraste o uno propio). Personalizable por tablero: acento, fuente, tamaño, esquinas, tinte, franja y partes visibles de las tarjetas, colores de tarea, columna y swimlane, columnas terminadas, imagen de fondo, modo daltónico, lectura cómoda y modo presentación. Con vista previa y exportar / importar.',
  icon: paletteIcon,
  defaultEnabled: false,
  settingsFields: SETTINGS_FIELDS,
  renderSettingsExtra: (props) => createElement(ThemeSettingsExtra, props),
  mountBoard: ({ config }) =>
    mountModernTheme(parseThemeOptions(config), {
      saveMode: (mode) => {
        void sendMessage({
          type: 'SET_TOOL_CONFIG',
          toolId: TOOL_ID,
          config: { ...config, mode },
        }).catch((err) => console.warn('[OpoKanbanTools] theme mode not saved', err));
      },
    }),
});
