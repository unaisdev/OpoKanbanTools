import { registerTool } from '@/src/core/registry';
import { mountLabelColors, parseMapping } from './labelColors';

export const TOOL_ID = 'label-colors';

/** Tag — Options card icon. */
const tagIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Colores de etiquetas',
  description:
    'Colorea las etiquetas por prefijo (tp:us y tp:bug comparten color, pr:… otro) en las tarjetas y en la tarea abierta, para leerlas de un vistazo.',
  icon: tagIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'mapping',
      label: 'Colores personalizados',
      description:
        'Opcional. prefijo=color separados por comas; el resto recibe un color automático estable. Ej.: pr=#3b82f6, tp=#8b5cf6, back=#f97316',
      type: 'text',
      placeholder: 'pr=#3b82f6, tp=#8b5cf6',
      defaultValue: '',
    },
    {
      key: 'sprintNumbers',
      label: 'Etiquetas numéricas como sprint',
      description: 'Muestra 22, 23… como etiquetas de sprint neutras (S22).',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) =>
    mountLabelColors({
      mapping: parseMapping(config.mapping),
      sprintNumbers: config.sprintNumbers !== false,
    }),
});
