import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { DEFAULT_PLATFORMS, DEFAULT_PROJECT_ID, FirebaseAbModal } from './FirebaseAbModal';

export const TOOL_ID = 'firebase-ab';

/** Flask — Options, sidebar bubble and modal header. */
const abIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9.5V3"/><path d="M7.5 15h9"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Test A/B en Firebase',
  description:
    'Botón en el lateral de la tarea para preparar un test A/B de Remote Config: parámetro, variantes con sus valores, plataformas, porcentaje de usuarios y objetivos. Copia cada valor y abre A/B Testing en la consola de Firebase (Firebase no permite crearlos por API).',
  icon: abIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'projectId',
      label: 'Proyecto de Firebase',
      description: 'ID del proyecto cuya consola se abre.',
      type: 'text',
      placeholder: DEFAULT_PROJECT_ID,
      defaultValue: DEFAULT_PROJECT_ID,
    },
    {
      key: 'platforms',
      label: 'Plataformas por defecto',
      description: 'android, ios y/o web, separadas por comas. Se crea un experimento por plataforma.',
      type: 'text',
      placeholder: DEFAULT_PLATFORMS,
      defaultValue: DEFAULT_PLATFORMS,
    },
    {
      key: 'goal',
      label: 'Objetivo principal por defecto',
      description: 'Métrica de Firebase o evento de Analytics. Vacío: se elige en cada test.',
      type: 'text',
      defaultValue: '',
    },
  ],
  // createElement (not a function call): the modal uses hooks.
  renderModal: (props) => createElement(FirebaseAbModal, props),
});
