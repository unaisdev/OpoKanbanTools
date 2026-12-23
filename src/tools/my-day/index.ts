import { registerTool } from '@/src/core/registry';
import { mountMyDay } from './myDay';

export const TOOL_ID = 'my-day';

/** Calendar with a check — Options card icon. */
const myDayIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/></svg>`;

const names = (value: unknown, fallback: string): Set<string> =>
  new Set(
    (typeof value === 'string' ? value : fallback)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

registerTool({
  id: TOOL_ID,
  name: 'Mi día',
  description:
    'Botón en la cabecera con tus tareas por columna, la tarea del temporizador, el tiempo registrado hoy y lo que has terminado hoy. Copia un resumen listo para la daily.',
  icon: myDayIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'doneColumns',
      label: 'Columnas de terminado',
      description: 'Separadas por comas. Sus tareas de hoy salen en «Terminado hoy».',
      type: 'text',
      defaultValue: 'Done',
    },
    {
      key: 'hideColumns',
      label: 'Columnas que no se muestran',
      description: 'Separadas por comas (por ejemplo, Backlog).',
      type: 'text',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) =>
    mountMyDay({
      doneColumns: names(config.doneColumns, 'Done'),
      hideColumns: names(config.hideColumns, ''),
    }),
});
