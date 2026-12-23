import { registerTool } from '@/src/core/registry';
import { mountQuickSearch } from './quickSearch';

export const TOOL_ID = 'quick-search';

/** Magnifier — Options card icon. */
const searchIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Búsqueda global (⌘K)',
  description:
    '⌘K / Ctrl+K abre un buscador de tareas de todo el tablero (también carriles plegados y Done) por título, etiqueta, persona, columna o ID. Enter abre la tarea.',
  icon: searchIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'excludeColumns',
      label: 'Columnas que no se buscan',
      description: 'Separadas por comas (por ejemplo, Done). Vacío: todas.',
      type: 'text',
      defaultValue: '',
    },
    {
      key: 'slash',
      label: 'Abrir también con /',
      description: 'La tecla / (fuera de campos de texto) abre el buscador.',
      type: 'boolean',
      defaultValue: false,
    },
  ],
  mountBoard: ({ config }) =>
    mountQuickSearch({
      excludeColumns: new Set(
        (typeof config.excludeColumns === 'string' ? config.excludeColumns : '')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
      slash: config.slash === true,
    }),
});
