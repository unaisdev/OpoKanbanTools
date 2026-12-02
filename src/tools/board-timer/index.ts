import { registerTool } from '@/src/core/registry';
import { mountBoardTimer } from './boardTimer';

export const TOOL_ID = 'board-timer';

/** Stopwatch — Options card icon. */
const timerIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M10 2h4"/><path d="M12 2v3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Board Timer',
  description:
    'Botón ▶/■ en cada tarjeta del tablero para iniciar o parar el timer de KanbanFlow sin abrir la tarea.',
  icon: timerIcon,
  // No credentials needed, so it is on by default.
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'alwaysVisible',
      label: 'Mostrar siempre el botón en todas las tarjetas',
      description:
        'Desactivado: el botón ▶ solo aparece al pasar el ratón por la tarjeta. La tarea con el timer en marcha siempre muestra ■.',
      type: 'boolean',
      defaultValue: false,
    },
  ],
  mountBoard: ({ config }) =>
    mountBoardTimer({ alwaysVisible: config.alwaysVisible === true }),
});
