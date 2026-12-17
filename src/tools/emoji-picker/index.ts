import { registerTool } from '@/src/core/registry';
import { mountEmojiPicker } from './emojiPicker';

export const TOOL_ID = 'emoji-picker';

/** Smiley — Options card icon. */
const smileyIcon = `<svg xmlns="http://www.w3.org/2000/svg" class="okt-bubble__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 14.5s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01"/><path d="M15 9.5h.01"/></svg>`;

registerTool({
  id: TOOL_ID,
  name: 'Selector de emoji',
  description:
    'Botón con una carita en todos los editores de texto (descripción y comentarios, en modo Visual y Write, y la nota privada): busca un emoji por nombre en español o elígelo por categoría y se inserta donde está el cursor. Recuerda los últimos que usaste.',
  icon: smileyIcon,
  defaultEnabled: true,
  settingsFields: [
    {
      key: 'closeOnPick',
      label: 'Cerrar al elegir un emoji',
      description:
        'Si no, el selector sigue abierto para insertar varios (Esc o clic fuera lo cierran). Con Mayús + clic siempre se queda abierto.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  mountBoard: ({ config }) => mountEmojiPicker({ closeOnPick: config.closeOnPick !== false }),
});
