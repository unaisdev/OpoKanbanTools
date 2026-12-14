import { registerTool } from '@/src/core/registry';
import { mountStaleTasks } from './staleTasks';

export const TOOL_ID = 'stale-tasks';

/** Hourglass — Options card icon. */
const hourglassIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h12"/><path d="M6 22h12"/><path d="M7 2v4a5 5 0 0 0 10 0V2"/><path d="M7 22v-4a5 5 0 0 1 10 0v4"/></svg>`;

function positiveInt(value: unknown, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

registerTool({
  id: TOOL_ID,
  name: 'Tareas estancadas',
  description:
    'Marca las tarjetas que llevan demasiado tiempo en la misma columna con una etiqueta de días (ámbar y roja), para detectar bloqueos y reviews olvidadas.',
  icon: hourglassIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'warnDays',
      label: 'Aviso (días)',
      description: 'Días en la columna para mostrar la etiqueta ámbar.',
      type: 'text',
      placeholder: '2',
      defaultValue: '2',
    },
    {
      key: 'alertDays',
      label: 'Alerta (días)',
      description: 'Días en la columna para la etiqueta roja.',
      type: 'text',
      placeholder: '5',
      defaultValue: '5',
    },
    {
      key: 'columns',
      label: 'Columnas',
      description:
        'Nombres separados por comas. Vacío: todas menos la primera (backlog) y la última (Done). Ej.: In progress, Review, Review Fail',
      type: 'text',
      placeholder: 'In progress, Review, Review Fail',
      defaultValue: '',
    },
    {
      key: 'businessDays',
      label: 'Contar solo días laborables',
      description: 'No cuenta sábados ni domingos.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) => {
    const warnDays = positiveInt(config.warnDays, 2);
    return mountStaleTasks({
      warnDays,
      alertDays: Math.max(warnDays, positiveInt(config.alertDays, 5)),
      columns: String(config.columns ?? '')
        .split(',')
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean),
      businessDays: config.businessDays !== false,
    });
  },
});
