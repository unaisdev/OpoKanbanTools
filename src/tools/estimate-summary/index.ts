import { registerTool } from '@/src/core/registry';
import {
  mountEstimateSummary,
  type EstimateMetric,
  type EstimateSort,
  type EstimateView,
} from './estimateSummary';

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export const TOOL_ID = 'estimate-summary';

/** People with a clock — Options card icon. */
const peopleIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 11.2-4.5"/><circle cx="17.5" cy="16.5" r="4.5"/><path d="M17.5 14.5v2l1.4 1"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Horas por persona',
  description:
    'En la cabecera del tablero, las horas de las tarjetas de cada persona (y el total), para ver la carga de un vistazo. Pasa el ratón por encima para ver el detalle por columna; clic en una persona resalta sus tarjetas. La barra se pliega y su menú permite ver solo tus horas o las de quien elijas, cambiar qué se suma y el orden (se recuerda en este navegador; aquí se eligen los valores por defecto).',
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
        { value: 'spent', label: 'Horas registradas' },
      ],
    },
    {
      key: 'view',
      label: 'Quién se muestra',
      description: '«Personas elegidas» se eligen en el menú de la barra.',
      type: 'select',
      defaultValue: 'all',
      options: [
        { value: 'all', label: 'Todos' },
        { value: 'me', label: 'Solo yo' },
        { value: 'chosen', label: 'Personas elegidas' },
      ],
    },
    {
      key: 'sort',
      label: 'Orden',
      type: 'select',
      defaultValue: 'hours',
      options: [
        { value: 'hours', label: 'Por horas (más primero)' },
        { value: 'name', label: 'Por nombre' },
        { value: 'me', label: 'Yo primero, luego por horas' },
      ],
    },
    {
      key: 'collapsed',
      label: 'Empezar plegada',
      description: 'Solo el total y tu chip, con «+N» para desplegar.',
      type: 'boolean',
      defaultValue: false,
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
      key: 'hideUnassigned',
      label: 'Ocultar «Sin asignar»',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'clickFilter',
      label: 'Clic para resaltar sus tarjetas',
      description:
        'Clic en una persona atenúa las tarjetas de los demás (Modo foco se pausa mientras tanto). Otro clic o Esc lo quita.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'capacity',
      label: 'Capacidad por persona (horas)',
      description:
        'Opcional. Cada chip se rellena según su parte de la capacidad, y por encima se marca en rojo.',
      type: 'text',
      placeholder: '30',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) =>
    mountEstimateSummary({
      metric: pick<EstimateMetric>(config.metric, ['estimate', 'remaining', 'spent'], 'estimate'),
      view: pick<EstimateView>(config.view, ['all', 'me', 'chosen'], 'all'),
      sort: pick<EstimateSort>(config.sort, ['hours', 'name', 'me'], 'hours'),
      collapsed: config.collapsed === true,
      hideUnassigned: config.hideUnassigned === true,
      clickFilter: config.clickFilter !== false,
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
