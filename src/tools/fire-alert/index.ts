import { registerTool } from '@/src/core/registry';
import { DEFAULT_CATEGORIES, parseCategories } from './categories';
import { mountFireAlert, normalizeName } from './fireAlert';

export const TOOL_ID = 'fire-alert';

/** Flame — Options card icon. */
const flameIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;

const DEFAULT_SWIMLANES = 'Fuegos';

registerTool({
  id: TOOL_ID,
  name: 'Aviso de fuegos',
  description:
    'Si el swimlane de fuegos está colapsado pero tiene tareas abiertas, lo marca con «🔥 N fuegos», de qué área son (app, front, aula… según sus etiquetas, cada una con su color) y el contador de cada columna afectada. Clic en el aviso para desplegarlo.',
  icon: flameIcon,
  defaultEnabled: false,
  settingsFields: [
    {
      key: 'swimlanes',
      label: 'Swimlanes de fuegos',
      description:
        'Nombres separados por comas (sin distinguir mayúsculas, acentos ni emojis).',
      type: 'text',
      placeholder: DEFAULT_SWIMLANES,
      defaultValue: DEFAULT_SWIMLANES,
    },
    {
      key: 'categories',
      label: 'Áreas',
      description:
        'Una por línea: nombre | etiquetas separadas por comas | color. Un * al final de una etiqueta cubre las que empiezan así (pr:aula*). El aviso y la fila toman el color del área si todos los fuegos son de la misma; si se mezclan o no tienen área, rojo.',
      type: 'textarea',
      placeholder: DEFAULT_CATEGORIES,
      defaultValue: DEFAULT_CATEGORIES,
    },
    {
      key: 'includeDone',
      label: 'Contar también la última columna (Done)',
      description: 'Por defecto solo cuentan los fuegos que siguen abiertos.',
      type: 'boolean',
      defaultValue: false,
    },
  ],
  mountBoard: ({ config }) => {
    const raw = String(config.swimlanes ?? '').trim() || DEFAULT_SWIMLANES;
    return mountFireAlert({
      swimlanes: raw.split(',').map(normalizeName).filter(Boolean),
      includeDone: config.includeDone === true,
      categories: parseCategories(
        typeof config.categories === 'string' ? config.categories : DEFAULT_CATEGORIES,
      ),
    });
  },
});
