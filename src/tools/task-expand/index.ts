import { registerTool } from '@/src/core/registry';
import { mountTaskExpand, parseTaskWidth, type TaskExpandOptions } from './taskExpand';

export const TOOL_ID = 'task-expand';

/** Diagonal arrows — Options card icon. */
const expandIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/></svg>`;

const SIZES: Array<TaskExpandOptions['size']> = ['wide', 'xl', 'max', 'custom'];

registerTool({
  id: TOOL_ID,
  name: 'Tarjeta ampliada',
  description:
    'Botones junto a la X de una tarea abierta para ampliarla (más ancha y con la descripción completa, sin el corte de «ver más») o ponerla a pantalla completa (también con Alt+Mayús+F). Se recuerda para las siguientes tareas.',
  icon: expandIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'size',
      label: 'Tamaño ampliado',
      description: 'Siempre deja hueco a la derecha para los botones laterales de la tarea.',
      type: 'select',
      defaultValue: 'xl',
      options: [
        { value: 'wide', label: 'Ancha (hasta 960 px)' },
        { value: 'xl', label: 'Muy ancha (hasta 1240 px)' },
        { value: 'max', label: 'Todo el ancho disponible' },
        { value: 'custom', label: 'Personalizado (ancho de abajo)' },
      ],
    },
    {
      key: 'customWidth',
      label: 'Ancho personalizado',
      description:
        'Con el tamaño «Personalizado». En píxeles (p. ej. 1100) o en % de la ventana (p. ej. 85%). Mínimo 600 px (el de KanbanFlow) o 30 %; nunca tapa los botones laterales. Si no es válido, se usa «Muy ancha».',
      type: 'text',
      placeholder: '1100 o 85%',
      defaultValue: '',
    },
    {
      key: 'fullDescription',
      label: 'Descripción completa',
      description: 'Al ampliar, la descripción se muestra entera (KanbanFlow la corta a 250 px).',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'fullscreen',
      label: 'Pantalla completa',
      description:
        'Otro botón (y Alt+Mayús+F) que pone la tarea a toda la ventana, dejando solo la franja de los botones laterales; con el panel del temporizador abierto, también su hueco. La descripción se muestra entera.',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'remember',
      label: 'Recordar',
      description:
        'Las siguientes tareas se abren ya ampliadas (o a pantalla completa) si la última lo estaba.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) =>
    mountTaskExpand({
      size: SIZES.includes(config.size as TaskExpandOptions['size'])
        ? (config.size as TaskExpandOptions['size'])
        : 'xl',
      customWidth: parseTaskWidth(config.customWidth),
      fullDescription: config.fullDescription !== false,
      remember: config.remember !== false,
      fullscreen: config.fullscreen !== false,
    }),
});
