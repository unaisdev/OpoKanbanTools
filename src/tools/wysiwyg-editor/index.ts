import { registerTool } from '@/src/core/registry';
import { DEFAULT_TEMPLATES, parseTemplates } from './templates';
import { DEFAULT_TYPE_TEMPLATES, mountTypeTemplates, parseTypeTemplates } from './typeTemplates';
import { mountViewTasks } from './viewTasks';
import { mountWysiwyg, type WysiwygOptions } from './wysiwyg';

export const TOOL_ID = 'wysiwyg-editor';

/** Pen on lines — Options card icon. */
const editorIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10"/><path d="M4 12h6"/><path d="M4 18h5"/><path d="M18.4 9.6a2 2 0 0 1 2.8 2.8L15 18.6l-3.6.9.9-3.6z"/></svg>`;

const MODES: Array<WysiwygOptions['defaultMode']> = ['last', 'visual', 'markdown'];

registerTool({
  id: TOOL_ID,
  name: 'Editor visual',
  description:
    'Pestaña «Visual» al editar la descripción o un comentario: editor WYSIWYG con barra de formato, menú «/», tablas, plantillas, tareas marcables, pantalla completa y borradores. Se sigue guardando como Markdown.',
  icon: editorIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'defaultMode',
      label: 'Modo al empezar a editar',
      description:
        'Recordar: abre el último modo que usaste (Visual la primera vez). Siempre puedes cambiar con las pestañas Visual / Write / Preview.',
      type: 'select',
      defaultValue: 'last',
      options: [
        { value: 'last', label: 'Recordar el último' },
        { value: 'visual', label: 'Visual' },
        { value: 'markdown', label: 'Markdown (Write)' },
      ],
    },
    {
      key: 'viewCheckboxes',
      label: 'Marcar tareas desde la descripción',
      description:
        'Las tareas «- [ ]» de la descripción se muestran como casillas: al marcarlas o desmarcarlas se guarda la descripción sin entrar a editar.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'drafts',
      label: 'Guardar borradores',
      description:
        'Si cierras la tarea sin guardar, el texto se guarda en este navegador y al volver a editar te ofrece restaurarlo.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'bubble',
      label: 'Barra de formato al seleccionar texto',
      description: 'Negrita, cursiva, tachado, código y enlace junto al texto seleccionado.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'templates',
      label: 'Plantillas',
      description:
        'Cada plantilla empieza con una línea [[Nombre]] seguida de su texto en Markdown. Se insertan con el botón de plantilla o escribiendo «/» en el editor.',
      type: 'textarea',
      defaultValue: DEFAULT_TEMPLATES,
    },
    {
      key: 'typeTemplates',
      label: 'Plantilla por tipo',
      description:
        'Una línea «etiqueta=Plantilla» por tipo. Si una tarea abierta no tiene descripción y tiene esa etiqueta, se ofrece empezarla con la plantilla (se abre el editor; guardas tú). Vacío: desactivado.',
      type: 'textarea',
      defaultValue: DEFAULT_TYPE_TEMPLATES,
    },
  ],
  mountBoard: ({ config }) => {
    const templates = parseTemplates(
      typeof config.templates === 'string' ? config.templates : DEFAULT_TEMPLATES,
    );
    const typeMap = parseTypeTemplates(
      typeof config.typeTemplates === 'string' ? config.typeTemplates : DEFAULT_TYPE_TEMPLATES,
    );
    const cleanupTypes = typeMap.size ? mountTypeTemplates(typeMap, templates) : null;
    const cleanupEditor = mountWysiwyg({
      defaultMode: MODES.includes(config.defaultMode as WysiwygOptions['defaultMode'])
        ? (config.defaultMode as WysiwygOptions['defaultMode'])
        : 'last',
      drafts: config.drafts !== false,
      bubble: config.bubble !== false,
      templates,
    });
    const cleanupView = config.viewCheckboxes !== false ? mountViewTasks() : null;
    return () => {
      cleanupTypes?.();
      cleanupView?.();
      cleanupEditor();
    };
  },
});
