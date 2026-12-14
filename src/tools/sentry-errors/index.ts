import { registerTool } from '@/src/core/registry';
import { mountSentryErrors } from './sentryErrors';

export const TOOL_ID = 'sentry-errors';

/** Bug — Options card icon. */
const bugIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 2 1.88 1.88M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Errores de Sentry',
  description:
    'Insignia en las tarjetas que enlazan una incidencia de Sentry con sus eventos y usuarios afectados, en rojo si sigue sin resolver y ha tenido eventos en las últimas 24 h. Usa el token de Sentry de las opciones.',
  icon: bugIcon,
  defaultEnabled: true,
  usesGlobalSecrets: ['sentry'],
  settingsFields: [
    {
      key: 'excludeColumns',
      label: 'Columnas sin insignia',
      description: 'Separadas por comas. Vacío: todas las columnas.',
      type: 'text',
      defaultValue: 'Done',
    },
  ],
  mountBoard: ({ config }) =>
    mountSentryErrors({
      excludeColumns: new Set(
        (typeof config.excludeColumns === 'string' ? config.excludeColumns : 'Done')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    }),
});
