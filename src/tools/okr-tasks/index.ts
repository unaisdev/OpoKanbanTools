import { registerTool } from '@/src/core/registry';
import { parseMapping } from '@/src/tools/label-colors/labelColors';
import { mountOkrTasks } from './okrTasks';

export const TOOL_ID = 'okr-tasks';

/** Target — Options card icon. */
const targetIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>`;

const DEFAULT_PREFIX = 'okr:';

registerTool({
  id: TOOL_ID,
  name: 'Tareas OKR',
  description:
    'Las tarjetas con etiqueta de OKR (okr:metodo, okr:jueces…) se distinguen en el tablero con el color de su objetivo, y un botón en la cabecera filtra el tablero: solo tareas OKR, un objetivo concreto o las que no tienen OKR.',
  icon: targetIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'prefix',
      label: 'Prefijo de las etiquetas OKR',
      description: 'Las etiquetas que empiezan así marcan la tarea como OKR; lo que sigue es el objetivo.',
      type: 'text',
      placeholder: DEFAULT_PREFIX,
      defaultValue: DEFAULT_PREFIX,
    },
    {
      key: 'highlight',
      label: 'Resaltar las tarjetas OKR',
      description:
        'Marco del color del objetivo y badge arriba a la izquierda con el objetivo. Desactivado, solo se resalta la etiqueta okr:….',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'style',
      label: 'Al filtrar, las demás tarjetas',
      type: 'select',
      defaultValue: 'dim',
      options: [
        { value: 'dim', label: 'Atenuar' },
        { value: 'hide', label: 'Ocultar' },
      ],
    },
    {
      key: 'colors',
      label: 'Colores por objetivo',
      description:
        'Opcional: objetivo=color separados por comas (metodo=#10b981, jueces=#8b5cf6). Los demás toman un color fijo según su nombre.',
      type: 'text',
      placeholder: 'metodo=#10b981, jueces=#8b5cf6',
      defaultValue: '',
    },
  ],
  mountBoard: ({ config }) =>
    mountOkrTasks({
      prefix: (typeof config.prefix === 'string' && config.prefix.trim().toLowerCase()) || DEFAULT_PREFIX,
      highlight: config.highlight !== false,
      style: config.style === 'hide' ? 'hide' : 'dim',
      colors: parseMapping(config.colors),
    }),
});
