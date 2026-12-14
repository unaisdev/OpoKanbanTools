import { registerTool } from '@/src/core/registry';
import { mountTaskLink, type TaskLinkFormat } from './taskLink';

export const TOOL_ID = 'task-link';

/** Chain link — Options card icon. */
const linkIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;

const FORMATS: TaskLinkFormat[] = ['url', 'markdown', 'rich'];

registerTool({
  id: TOOL_ID,
  name: 'Copiar enlace',
  description:
    'Botón junto a la X de una tarea abierta que copia su enlace (kanbanflow.com/t/…) al portapapeles con un clic.',
  icon: linkIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'format',
      label: 'Qué se copia',
      type: 'select',
      defaultValue: 'url',
      options: [
        { value: 'url', label: 'Solo la URL' },
        { value: 'markdown', label: 'Enlace Markdown: [Título](URL)' },
        {
          value: 'rich',
          label: 'Enlace con el título (Slack, Docs, correo…; la URL en texto plano)',
        },
      ],
    },
  ],
  mountBoard: ({ config }) =>
    mountTaskLink({
      format: FORMATS.includes(config.format as TaskLinkFormat)
        ? (config.format as TaskLinkFormat)
        : 'url',
    }),
});
