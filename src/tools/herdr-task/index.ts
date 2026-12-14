import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { ABRIR_TOOL_ID } from './client';
import { DEFAULT_REPO, DEFAULT_TARGET, HerdrTaskModal } from './HerdrTaskModal';

export const TOOL_ID = ABRIR_TOOL_ID;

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
        'Carpeta del clon en este equipo. El diálogo la rellena con los repos que Orca tenga aquí; si no, escríbela. No es la misma ruta para todo el mundo.',
      type: 'text',
      placeholder: 'p. ej. ~/Documents/Git/react-web-app',
      defaultValue: DEFAULT_REPO,
    },
    {
      key: 'orcaPath',
      label: 'Ruta de Orca',
      description:
        'Opcional. Vacío: se busca orca en el PATH y en Orca.app, dentro de Aplicaciones o ~/Applications. Si está en otro sitio, pon la ruta del binario o de la app.',
      type: 'text',
      placeholder: '/Applications/Orca.app',
      defaultValue: '',
    },
  ],
  // createElement (not a function call): the modal uses hooks.
  renderModal: (props) => createElement(HerdrTaskModal, props),
});
