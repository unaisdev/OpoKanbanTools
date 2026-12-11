import { registerTool } from '@/src/core/registry';
import { mountCollapsibleSections } from './collapsibleSections';

export const TOOL_ID = 'collapsible-sections';

/** Chevron over lines — Options card icon. */
const foldIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 3 3 3-3"/><path d="M13 7h7"/><path d="M8 13h12"/><path d="M8 18h12"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Secciones plegables',
  description:
    'En una tarea abierta, los títulos H1, H2, H3 y los párrafos en negrita pliegan o despliegan lo que hay debajo hasta el siguiente título. Alt+clic pliega o despliega todos. Solo cambia la vista: la descripción no se modifica.',
  icon: foldIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'bold',
      label: 'Negritas como títulos',
      description: 'Un párrafo que solo tiene texto en negrita («**Contexto**») también se puede plegar.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'comments',
      label: 'También en comentarios',
      description: 'Los comentarios con títulos también se pueden plegar.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'startCollapsed',
      label: 'Empezar plegadas',
      description: 'Las secciones se muestran plegadas hasta que las abres.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'remember',
      label: 'Recordar por tarea',
      description:
        'Guarda en este navegador qué secciones dejaste plegadas o abiertas en cada tarea (60 días).',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) =>
    mountCollapsibleSections({
      bold: config.bold !== false,
      comments: config.comments !== false,
      startCollapsed: config.startCollapsed === true,
      remember: config.remember !== false,
    }),
});
