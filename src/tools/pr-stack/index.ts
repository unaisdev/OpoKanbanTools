import { registerTool } from '@/src/core/registry';
import { mountPrStack } from './prStack';

export const TOOL_ID = 'pr-stack';

/** Stacked layers — Options card icon. */
const stackIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/><path d="m3 17.5 9 5 9-5"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'PRs apiladas',
  description:
    'Agrupa las tareas cuyas PRs dependen unas de otras (la rama base de una PR es la rama de otra). La tarea padre lista sus PRs hijas y oculta las tarjetas hijas de su misma columna; clic en «N PRs apiladas» para mostrarlas. Usa el token de GitHub de las opciones.',
  icon: stackIcon,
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
      key: 'excludeColumns',
      label: 'Columnas sin agrupar',
      description: 'Separadas por comas. Sus tareas no se consultan ni se agrupan.',
      type: 'text',
      defaultValue: 'Done',
    },
  ],
  mountBoard: ({ config }) =>
    mountPrStack({
      fieldName: String(config.fieldName ?? '').trim() || 'Link PR',
      excludeColumns: new Set(
        (typeof config.excludeColumns === 'string' ? config.excludeColumns : 'Done')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    }),
});
