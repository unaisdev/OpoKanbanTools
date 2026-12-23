import { registerTool } from '@/src/core/registry';
import { mountColumnResize } from './columnResize';

export const TOOL_ID = 'column-resize';

/** Two-way horizontal arrows between bars — Options card icon. */
const resizeIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4v16"/><path d="M21 4v16"/><path d="M7 12h10"/><path d="m10 9-3 3 3 3"/><path d="m14 9 3 3-3 3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Ancho de columnas',
  description:
    'Arrastra el borde derecho de la cabecera de una columna para cambiar su ancho. Se guarda por tablero en este navegador y se mantiene al recargar. Doble clic en el borde vuelve a los anchos automáticos.',
  icon: resizeIcon,
  defaultEnabled: true,
  settingsFields: [],
  mountBoard: () => mountColumnResize(),
});
