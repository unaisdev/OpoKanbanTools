import { registerTool } from '@/src/core/registry';
import { mountFocusMode } from './focusMode';

export const TOOL_ID = 'focus-mode';

/** Focus frame — Options card icon. */
const focusIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M3 8V5a2 2 0 0 1 2-2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Modo foco',
  description:
    'Botón en la cabecera del tablero que atenúa (u oculta) las tarjetas que no tienen tu avatar, para centrarte en tus tareas.',
  icon: focusIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'style',
      label: 'Otras tarjetas',
      type: 'select',
      defaultValue: 'dim',
      options: [
        { value: 'dim', label: 'Atenuar' },
        { value: 'hide', label: 'Ocultar' },
      ],
    },
    {
      key: 'includeUnassigned',
      label: 'Incluir tareas sin asignar',
      description: 'Las tarjetas sin nadie asignado también se resaltan.',
      type: 'boolean',
      defaultValue: false,
    },
  ],
  mountBoard: ({ config }) =>
    mountFocusMode({
      style: config.style === 'hide' ? 'hide' : 'dim',
      includeUnassigned: config.includeUnassigned === true,
    }),
});
