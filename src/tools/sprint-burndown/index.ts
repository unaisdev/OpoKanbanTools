import { registerTool } from '@/src/core/registry';
import { mountSprintBurndown } from './sprintBurndown';

export const TOOL_ID = 'sprint-burndown';

/** Falling line on axes — Options card icon. */
const burnIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 7 4 5 3-2 5 6"/></svg>`;

const LENGTHS = [7, 14, 21, 28];

const list = (value: unknown): Set<string> =>
  new Set(
    String(value ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

registerTool({
  id: TOOL_ID,
  name: 'Burndown del sprint',
  description:
    'En la cabecera del tablero, lo que queda del sprint con una minigráfica y si vais por delante o por detrás de lo ideal. Clic para ver la gráfica completa día a día, del equipo o de cada persona.',
  icon: burnIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'sprintStart',
      label: 'Inicio de un sprint',
      description:
        'Primer día de cualquier sprint (AAAA-MM-DD), pasado o futuro. Los siguientes se calculan solos con la duración.',
      type: 'text',
      defaultValue: '',
    },
    {
      key: 'length',
      label: 'Duración del sprint',
      type: 'select',
      defaultValue: '14',
      options: LENGTHS.map((d) => ({
        value: String(d),
        label: `${d / 7} ${d === 7 ? 'semana' : 'semanas'}`,
      })),
    },
    {
      key: 'unit',
      label: 'Qué contar',
      description:
        'Horas: estimación de las tareas (las terminadas sin estimar cuentan con su tiempo registrado). Tareas: cuántas quedan abiertas.',
      type: 'select',
      defaultValue: 'hours',
      options: [
        { value: 'hours', label: 'Horas estimadas' },
        { value: 'tasks', label: 'Número de tareas' },
      ],
    },
    {
      key: 'chip',
      label: 'En la cabecera',
      description: 'El panel muestra siempre el equipo y el burndown de cada persona.',
      type: 'select',
      defaultValue: 'team',
      options: [
        { value: 'team', label: 'Burndown del equipo' },
        { value: 'me', label: 'Mi burndown' },
      ],
    },
    {
      key: 'split',
      label: 'Repartir tareas compartidas',
      description:
        'En el burndown por persona, una tarea con varios miembros se divide entre ellos (si no, cuenta entera para cada uno).',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'swimlanes',
      label: 'Carriles',
      description: 'Nombres separados por comas (por ejemplo, el de tu squad). Vacío: todos.',
      type: 'text',
      defaultValue: '',
    },
    {
      key: 'doneColumns',
      label: 'Columnas de terminado',
      description: 'Nombres separados por comas.',
      type: 'text',
      defaultValue: 'Done',
    },
    {
      key: 'excludeColumns',
      label: 'Columnas que no cuentan',
      description: 'Nombres separados por comas (por ejemplo, un backlog en el mismo tablero).',
      type: 'text',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) => {
    const length = Number.parseInt(String(config.length ?? '14'), 10);
    return mountSprintBurndown({
      sprintStart: String(config.sprintStart ?? '').trim(),
      length: LENGTHS.includes(length) ? length : 14,
      unit: config.unit === 'tasks' ? 'tasks' : 'hours',
      swimlanes: list(config.swimlanes),
      doneColumns: list(config.doneColumns ?? 'Done'),
      excludeColumns: list(config.excludeColumns),
      split: config.split === true,
      chip: config.chip === 'me' ? 'me' : 'team',
    });
  },
});
