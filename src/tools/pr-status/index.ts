import { registerTool } from '@/src/core/registry';
import { mountPrStatus } from './prStatus';

export const TOOL_ID = 'pr-status';

/** Pull request — Options card icon. */
const prIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7"/><path d="M18 15.5V9a3 3 0 0 0-3-3h-4"/><path d="m13 3.5-2.5 2.5L13 8.5"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Estado de PR',
  description:
    'Muestra en cada tarjeta la PR de GitHub enlazada (campo «Link PR»): abierta, borrador, mergeada o cerrada, con el estado de los checks y la review. Clic para abrirla.',
  icon: prIcon,
  defaultEnabled: false,
  usesGlobalSecrets: ['github'],
  settingsFields: [
    {
      key: 'fieldName',
      label: 'Campo con el enlace a la PR',
      description:
        'Nombre del campo personalizado de KanbanFlow. Si no existe, se usa cualquier campo con una URL de PR.',
      type: 'text',
      placeholder: 'Link PR',
      defaultValue: 'Link PR',
    },
    {
      key: 'skipDone',
      label: 'Ocultar en la última columna (Done)',
      description: 'Las PRs de tareas terminadas suelen estar mergeadas; evita peticiones innecesarias.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) =>
    mountPrStatus({
      fieldName: String(config.fieldName ?? '').trim() || 'Link PR',
      skipDone: config.skipDone !== false,
    }),
});
