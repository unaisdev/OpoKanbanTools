import { createElement } from 'react';
import { registerTool } from '@/src/core/registry';
import { mountBookmarks, type BookmarkOptions } from './bookmarks';
import { BookmarksSettingsExtra } from './settingsExtra';

export const TOOL_ID = 'bookmarks';

/** Star — Options card icon. */
const starIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 2.8a.6.6 0 0 1 1 0l2.6 5.3 5.8.8a.6.6 0 0 1 .3 1l-4.2 4.1 1 5.8a.6.6 0 0 1-.9.6L12 17.7l-5.2 2.7a.6.6 0 0 1-.8-.6l1-5.8-4.3-4.1a.6.6 0 0 1 .3-1l5.9-.8z"/></svg>`;

const NOTE_ON_CARD: Array<BookmarkOptions['noteOnCard']> = ['none', 'icon', 'line'];

registerTool({
  id: TOOL_ID,
  name: 'Marcadores y notas',
  description:
    'Una estrella en cada tarjeta para marcar las tareas a las que quieres volver y una nota privada en cada tarea abierta. Solo las ves tú: se guardan en este navegador. Un botón en la cabecera las lista y puede atenuar el resto de tarjetas.',
  icon: starIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'hoverStar',
      label: 'Estrella al pasar el ratón',
      description:
        'La estrella aparece en cualquier tarjeta al pasar el ratón. Si no, se marca desde la tarea abierta (las marcadas siempre la muestran).',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'noteOnCard',
      label: 'Nota en la tarjeta',
      type: 'select',
      defaultValue: 'icon',
      options: [
        { value: 'icon', label: 'Un icono (la nota, al pasar el ratón)' },
        { value: 'line', label: 'El principio de la nota, bajo las etiquetas' },
        { value: 'none', label: 'Nada (solo en la tarea abierta)' },
      ],
    },
  ],
  renderSettingsExtra: (props) => createElement(BookmarksSettingsExtra, props),
  mountBoard: ({ config }) =>
    mountBookmarks({
      hoverStar: config.hoverStar !== false,
      noteOnCard: NOTE_ON_CARD.includes(config.noteOnCard as BookmarkOptions['noteOnCard'])
        ? (config.noteOnCard as BookmarkOptions['noteOnCard'])
        : 'icon',
    }),
});
