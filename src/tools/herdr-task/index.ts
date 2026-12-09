import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { DEFAULT_REPO, DEFAULT_TARGET, HerdrTaskModal } from './HerdrTaskModal';

export const TOOL_ID = 'herdr-task';

/** Terminal with a sparkle — Options, sidebar bubble and modal header. */
const herdrIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3"/><path d="M12 15h3"/><path d="M18 6.5v3"/><path d="M16.5 8h3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Abrir en Herdr',
  description:
    'Botón en el lateral de la tarea que la abre en Herdr (en este equipo). En la app de Herdr crea el worktree de la rama y le abre un space con Claude, dependencias y Metro; en Herdr TUI lanza Claude con /herdr-task. Necesita el conector local (native-host/install.sh).',
  icon: herdrIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'target',
      label: 'Abrir en',
      description:
        'App de Herdr: el diálogo propone la rama, crea el worktree en la carpeta de worktrees de la app y abre un space. Herdr TUI: abre Claude en el workspace del checkout principal y la skill /herdr-task hace el resto.',
      type: 'select',
      options: [
        { value: 'app', label: 'App de Herdr' },
        { value: 'tui', label: 'Herdr TUI (/herdr-task)' },
      ],
      defaultValue: DEFAULT_TARGET,
    },
    {
      key: 'repoPath',
      label: 'Checkout principal del repo',
      description:
        'Repo del que se crean los worktrees (y del que se copian ficheros locales y dependencias). En Herdr TUI, carpeta donde se abre Claude (su workspace o uno nuevo).',
      type: 'text',
      placeholder: DEFAULT_REPO,
      defaultValue: DEFAULT_REPO,
    },
  ],
  // createElement (not a function call): the modal uses hooks.
  renderModal: (props) => createElement(HerdrTaskModal, props),
});
