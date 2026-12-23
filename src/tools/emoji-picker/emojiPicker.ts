import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './emojiPicker.css?inline';
import {
  createEmojiButton,
  destroyEmojiPicker,
  ENABLED_ATTR,
  setEmojiPickerOptions,
  type EmojiPickerOptions,
} from './picker';

/** Right-hand tools of KanbanFlow's editors (description, comments). */
const TOOLS_SELECTOR = '.taskDetails-textEditorToolbarTools';
const EDITOR_SELECTOR = '.taskDetails-textEditor';
/** The visual editor's content, while its Visual tab is on. */
const VISUAL_SELECTOR = ':scope.okt-wysiwyg-on .okt-wysiwyg__content';
const TEXTAREA_SELECTOR = 'textarea.taskDetails-textEditorInput';
const BUTTON_SELECTOR = ':scope > .okt-emoji-btn';

/**
 * Where an editor's emoji goes: the visual editor when it is showing,
 * otherwise KanbanFlow's Markdown textarea (Write tab).
 */
function editorTarget(editor: HTMLElement | null): HTMLElement | null {
  if (!editor) return null;
  return (
    editor.querySelector<HTMLElement>(VISUAL_SELECTOR) ??
    editor.querySelector<HTMLTextAreaElement>(TEXTAREA_SELECTOR)
  );
}

/**
 * Smiley button in every KanbanFlow text editor (task description, new and
 * edited comments), in Write and Visual mode. The Preview tab has no toolbar,
 * so no button. Other editors (the private note) create their own with
 * `createEmojiButton`; it shows while this tool is on.
 */
export function mountEmojiPicker(options: EmojiPickerOptions): () => void {
  setEmojiPickerOptions(options);
  const removeStyle = mountStyle('emoji-picker', css);
  document.documentElement.setAttribute(ENABLED_ATTR, '');

  const onTools = (tools: HTMLElement[]): void => {
    for (const bar of tools) {
      if (bar.querySelector(BUTTON_SELECTOR)) continue;
      const btn = createEmojiButton(
        () => editorTarget(btn.closest<HTMLElement>(EDITOR_SELECTOR)),
        'okt-emoji-btn--kf',
        // Inside the editor: a click outside it saves and closes it.
        () => btn.closest<HTMLElement>(EDITOR_SELECTOR),
      );
      // Before KanbanFlow's "formatting help" (?) link, the last tool.
      const help = bar.querySelector(':scope > [class*="FormattingHelp"]');
      if (help) help.before(btn);
      else bar.append(btn);
    }
  };
  const unwatch = watchElements(TOOLS_SELECTOR, onTools);

  return () => {
    unwatch();
    destroyEmojiPicker();
    document.querySelectorAll('.okt-emoji-btn--kf').forEach((b) => b.remove());
    document.documentElement.removeAttribute(ENABLED_ATTR);
    removeStyle();
  };
}
