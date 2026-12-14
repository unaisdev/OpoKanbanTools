import { registerTool } from '@/src/core/registry';
import { mountCompactDone } from './compactDone';

export const TOOL_ID = 'compact-done';

/** Stacked list collapsing — Options card icon. */
const collapseIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Done compacto',
  description:
    'Pliega los grupos por fecha antiguos de Done (y de cualquier columna agrupada por fecha). Clic en el nombre del grupo para abrirlo o cerrarlo; muestra cuántas tareas tiene.',
  icon: collapseIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'openGroups',
      label: 'Grupos abiertos',
      description: 'Cuántos grupos recientes (Today, Yesterday…) quedan desplegados.',
      type: 'select',
      defaultValue: '1',
      options: [
        { value: '0', label: 'Ninguno' },
        { value: '1', label: '1' },
        { value: '2', label: '2' },
        { value: '3', label: '3' },
      ],
    },
  ],
  mountBoard: ({ config }) => {
    const n = Number.parseInt(String(config.openGroups ?? '1'), 10);
    return mountCompactDone({ openGroups: Number.isFinite(n) && n >= 0 ? n : 1 });
  },
});
