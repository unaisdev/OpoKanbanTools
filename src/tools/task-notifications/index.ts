import { registerTool } from '@/src/core/registry';
import { mountTaskNotifications } from './taskNotifications';

export const TOOL_ID = 'task-notifications';

/** Bell — Options card icon. */
const bellIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Avisos en tarjetas',
  description:
    'Campanita en las tarjetas con notificaciones sin leer de comentarios o menciones, e icono de información si lo pendiente son cambios (te asignan, la mueven…). Pasa el ratón para ver el detalle; al abrir la tarea se quita.',
  icon: bellIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'changes',
      label: 'Avisar también de cambios',
      description:
        'Icono de información para asignaciones, movimientos, fechas de vencimiento y subtareas. Desactivado: solo la campanita de comentarios.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) => mountTaskNotifications({ changes: config.changes !== false }),
});
