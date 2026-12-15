import { registerTool } from '@/src/core/registry';
import { mountDailyMode, parseNameList, parseSquads, type DailyOptions } from './dailyMode';

export const TOOL_ID = 'daily-mode';

/** Two people — Options card icon. */
const dailyIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;

const columnSet = (value: unknown, fallback: string): Set<string> =>
  new Set(
    (typeof value === 'string' ? value : fallback)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

const TURN_SECONDS = ['60', '90', '120', '150', '180', '240', '300'] as const;

registerTool({
  id: TOOL_ID,
  name: 'Modo daily',
  description:
    'Botón en la cabecera (o Alt+Mayús+D) para hacer la daily persona a persona, del squad que elijas: resalta sus tarjetas, lista lo que terminó o movió desde ayer y lo que tiene en curso, y lleva un temporizador de turno con aviso. Al acabar, un resumen con lo que habló cada uno.',
  icon: dailyIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'turnSeconds',
      label: 'Tiempo por persona',
      type: 'select',
      defaultValue: '120',
      section: 'Turnos',
      options: [
        { value: '60', label: '1 minuto' },
        { value: '90', label: '1 min 30 s' },
        { value: '120', label: '2 minutos' },
        { value: '150', label: '2 min 30 s' },
        { value: '180', label: '3 minutos' },
        { value: '240', label: '4 minutos' },
        { value: '300', label: '5 minutos' },
      ],
    },
    {
      key: 'sound',
      label: 'Sonido al acabar el turno',
      description: 'Dos pitidos suaves, solo en tu ordenador. El panel también se pone en rojo.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'autoNext',
      label: 'Pasar solo al siguiente',
      description: 'Al acabar el tiempo de alguien, el turno pasa al siguiente sin pulsar nada.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'squads',
      label: 'Squads',
      description:
        'Uno por línea: «Nombre | swimlanes | personas». Antes de empezar eliges con qué squad haces la daily (se recuerda). Las swimlanes van separadas por comas y vale con parte del nombre; si no pones ninguna, se usa el nombre del squad («Gremlins» incluye «[US] Gremlins»). Las personas son opcionales: si las pones, participan justo esas. Vacío: sin selector, todo el tablero.',
      type: 'textarea',
      section: 'Participantes',
      placeholder: 'Gremlins\nBugbusters | Bugbusters, Fuegos | Ana, Luis',
      defaultValue: 'Gremlins\nBugbusters',
    },
    {
      key: 'people',
      label: 'Quién participa (sin squad)',
      type: 'select',
      defaultValue: 'cards',
      options: [
        { value: 'cards', label: 'Quien tiene tareas en el tablero (sin contar Terminado)' },
        { value: 'all', label: 'Todos los usuarios del tablero' },
      ],
    },
    {
      key: 'swimlanes',
      label: 'Solo estas swimlanes (sin squad)',
      description:
        'Para la daily de «Todo el tablero». Separadas por comas; vale con parte del nombre. Vacío: todas. Decide quién participa; de cada persona se listan todas sus tareas.',
      type: 'text',
      placeholder: 'Gremlins, Fuegos',
      defaultValue: '',
    },
    {
      key: 'exclude',
      label: 'No incluir a',
      description: 'Nombres separados por comas (basta con el nombre de pila).',
      type: 'text',
      defaultValue: '',
    },
    {
      key: 'order',
      label: 'Orden',
      type: 'select',
      defaultValue: 'random',
      options: [
        { value: 'random', label: 'Aleatorio' },
        { value: 'name', label: 'Alfabético' },
        { value: 'custom', label: 'Fijo (lista de abajo)' },
      ],
    },
    {
      key: 'customOrder',
      label: 'Orden fijo',
      description:
        'Con el orden «Fijo». Nombres separados por comas; quien no esté en la lista va al final, por orden alfabético.',
      type: 'text',
      defaultValue: '',
    },
    {
      key: 'me',
      label: 'Tu turno',
      type: 'select',
      defaultValue: 'order',
      options: [
        { value: 'order', label: 'Según el orden' },
        { value: 'first', label: 'El primero' },
        { value: 'last', label: 'El último' },
      ],
    },
    {
      key: 'dim',
      label: 'Atenuar las demás tarjetas',
      description: 'Si no, las tarjetas de quien habla solo se rodean con un borde.',
      type: 'boolean',
      defaultValue: true,
      section: 'Tablero',
    },
    {
      key: 'scroll',
      label: 'Ir a sus tarjetas',
      description: 'En cada turno, el tablero se desplaza hasta la primera tarjeta de esa persona.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'doneColumns',
      label: 'Columnas de terminado',
      description: 'Separadas por comas. Sus tareas cuentan como «terminadas» si se cerraron desde el último día laborable.',
      type: 'text',
      defaultValue: 'Done',
    },
    {
      key: 'hideColumns',
      label: 'Columnas que no se listan',
      description: 'Separadas por comas (por ejemplo, Sprint). Sus tareas siguen resaltadas en el tablero.',
      type: 'text',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) => {
    const options: DailyOptions = {
      turnSeconds: Number(pick(String(config.turnSeconds), TURN_SECONDS, '120')),
      sound: config.sound !== false,
      autoNext: config.autoNext === true,
      people: pick(config.people, ['cards', 'all'] as const, 'cards'),
      swimlanes: parseNameList(config.swimlanes),
      squads: parseSquads(config.squads),
      exclude: parseNameList(config.exclude),
      order: pick(config.order, ['random', 'name', 'custom'] as const, 'random'),
      customOrder: parseNameList(config.customOrder),
      me: pick(config.me, ['order', 'first', 'last'] as const, 'order'),
      dim: config.dim !== false,
      scroll: config.scroll !== false,
      doneColumns: columnSet(config.doneColumns, 'Done'),
      hideColumns: columnSet(config.hideColumns, ''),
    };
    return mountDailyMode(options);
  },
});
