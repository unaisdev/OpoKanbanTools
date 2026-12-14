import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { DEFAULT_REPO, DEFAULT_TARGET, HerdrTaskModal } from './HerdrTaskModal';

export const TOOL_ID = 'abrir';

/** Terminal with a sparkle — Options, sidebar bubble and modal header. */
const herdrIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3"/><path d="M12 15h3"/><path d="M18 6.5v3"/><path d="M16.5 8h3"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Abrir',
  description:
    'Botón en el lateral de la tarea que la abre en el gestor elegido (en este equipo). Herdr y Orca crean o reutilizan el worktree de la rama; otro gestor es una opción más de «Abrir en» y una acción del conector local.',
  icon: herdrIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'target',
      label: 'Abrir en',
      description:
        'App de Herdr: propone la rama, crea el worktree en la carpeta de la app y abre un space. Herdr TUI: abre Claude en el checkout principal y /herdr-task hace el resto. Orca: el mismo diálogo de rama y abre o crea el worktree en Orca.',
      type: 'select',
      options: [
        { value: 'app', label: 'App de Herdr' },
        { value: 'tui', label: 'Herdr TUI (/herdr-task)' },
        { value: 'orca', label: 'Orca' },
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
