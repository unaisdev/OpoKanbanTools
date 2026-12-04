import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { DEFAULT_REPO, HerdrTaskModal } from './HerdrTaskModal';

export const TOOL_ID = 'herdr-task';

/** Terminal with a sparkle — Options, sidebar bubble and modal header. */
const herdrIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3"/><path d="M12 15h3"/><path d="M18 6.5v3"/><path d="M16.5 8h3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Abrir en Herdr',
  description:
    'Botón en el lateral de la tarea que abre Claude en Herdr (en este equipo) y lanza /herdr-task con esta tarea: worktree, dependencias, Metro y agente. Necesita el conector local (native-host/install.sh).',
  icon: herdrIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'repoPath',
      label: 'Checkout principal del repo',
      description:
        'Carpeta donde se abre Claude (debe tener su workspace en Herdr o se crea uno). La skill /herdr-task crea el worktree a partir de él.',
      type: 'text',
      placeholder: DEFAULT_REPO,
      defaultValue: DEFAULT_REPO,
    },
  ],
  // createElement (not a function call): the modal uses hooks.
  renderModal: (props) => createElement(HerdrTaskModal, props),
});
