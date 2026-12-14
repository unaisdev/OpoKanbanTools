import { registerTool } from '@/src/core/registry';
import { mountEstimateSummary } from './estimateSummary';

export const TOOL_ID = 'estimate-summary';

/** People with a clock — Options card icon. */
const peopleIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 11.2-4.5"/><circle cx="17.5" cy="16.5" r="4.5"/><path d="M17.5 14.5v2l1.4 1"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Horas por persona',
  description:
    'En la cabecera del tablero, las horas estimadas de las tarjetas de cada persona (y el total), para ver la carga de un vistazo. Pasa el ratón por encima para ver el detalle.',
  icon: peopleIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'metric',
      label: 'Qué sumar',
      type: 'select',
      defaultValue: 'estimate',
      options: [
        { value: 'estimate', label: 'Horas estimadas' },
        { value: 'remaining', label: 'Horas pendientes (estimado − registrado)' },
      ],
    },
    {
      key: 'excludeColumns',
      label: 'Columnas que no cuentan',
      description: 'Nombres separados por comas.',
      type: 'text',
      placeholder: 'Done',
      defaultValue: 'Done',
    },
    {
      key: 'split',
      label: 'Repartir las tareas compartidas',
      description:
        'Una tarea con varios miembros reparte sus horas entre ellos. Desactivado, cada uno suma la tarea entera.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'names',
      label: 'Mostrar nombres',
      description: 'El nombre junto a cada avatar. Desactivado, aparece al pasar el ratón.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'capacity',
      label: 'Capacidad por persona (horas)',
      description: 'Opcional. Por encima, la persona se marca en rojo.',
      type: 'text',
      placeholder: '30',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) =>
    mountEstimateSummary({
      metric: config.metric === 'remaining' ? 'remaining' : 'estimate',
      excludeColumns: new Set(
        String(config.excludeColumns ?? 'Done')
          .split(',')
          .map((name) => name.trim().toLowerCase())
          .filter(Boolean),
      ),
      split: config.split === true,
      names: config.names === true,
      capacity: Math.max(0, Number(String(config.capacity ?? '').replace(',', '.')) || 0),
    }),
});
