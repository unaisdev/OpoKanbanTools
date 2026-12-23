import { registerTool } from '@/src/core/registry';
import { mountTaskRelations } from './taskRelations';

export const TOOL_ID = 'task-relations';

/** Linked nodes — Options card icon. */
const relationsIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><rect x="14" y="3" width="7" height="6" rx="1.5"/><path d="M10 6h4M6.5 9v6.5a1.5 1.5 0 0 0 1.5 1.5h6"/></svg>`;

const columnSet = (value: unknown, fallback: string): Set<string> =>
  new Set(
    (typeof value === 'string' ? value : fallback)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

registerTool({
  id: TOOL_ID,
  name: 'Relaciones entre tareas',
  description:
    'Muestra las relaciones de KanbanFlow (Relates to, Depends on, Required by) en las tarjetas: cuántas relacionadas están terminadas, «Espera» si una dependencia sigue abierta y «Bloquea» si otras esperan a esta. Al pasar el ratón resalta las tarjetas relacionadas; al hacer clic, las lista. En la tarea abierta, progreso, estado de cada relación y «Resaltar en el tablero».',
  icon: relationsIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'doneColumns',
      label: 'Columnas terminadas',
      description: 'Separadas por comas. Una tarea relacionada en estas columnas cuenta como terminada.',
      type: 'text',
      defaultValue: 'Done',
    },
    {
      key: 'skipColumns',
      label: 'Columnas sin insignia',
      description: 'Separadas por comas. Sus tarjetas no muestran la insignia ni se consultan.',
      type: 'text',
      defaultValue: 'Done',
    },
    {
      key: 'hoverHighlight',
      label: 'Resaltar al pasar el ratón',
      description: 'Atenúa el resto del tablero mientras el ratón está sobre la insignia.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) =>
    mountTaskRelations({
      doneColumns: columnSet(config.doneColumns, 'Done'),
      skipColumns: columnSet(config.skipColumns, 'Done'),
      hoverHighlight: config.hoverHighlight !== false,
    }),
});
