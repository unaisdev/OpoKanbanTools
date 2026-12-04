import { watchElements } from '@/src/inject/domWatcher';
import {
  countTasks,
  decorateTaskItems,
  setTaskState,
  setTextareaValue,
  syncCheckAttribute,
} from './tasks';
import { setAutoVisualPaused } from './wysiwyg';

const DESCRIPTION_SELECTOR = '.taskDetails-description.markdown';
const SAVING_CLASS = 'okt-task-saving';
const OPEN_TIMEOUT_MS = 3000;

const bound = new WeakSet<HTMLInputElement>();
let busy = false;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

async function waitFor<T>(get: () => T | null, timeoutMs: number): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = get();
    if (value) return value;
    await nextFrame();
  }
  return null;
}

/**
 * Saves the new task state through KanbanFlow's own description editor:
 * open it, flip the `[ ]` / `[x]` in the Markdown, press Save. This keeps
 * permissions, history and real-time sync exactly as a manual edit.
 */
async function saveTaskState(
  description: HTMLElement,
  index: number,
  checked: boolean,
  total: number,
): Promise<void> {
  const section =
    description.closest<HTMLElement>('.taskDetails-descriptionSection') ??
    description.parentElement;
  if (!section) throw new Error('No se encontró la descripción.');

  section.classList.add(SAVING_CLASS);
  setAutoVisualPaused(true);
  try {
    description.click();
    const textarea = await waitFor(
      () =>
        section.querySelector<HTMLTextAreaElement>(
          'textarea.taskDetails-textEditorInput',
        ),
      OPEN_TIMEOUT_MS,
    );
    if (!textarea) {
      throw new Error('No se pudo abrir la descripción para editarla (¿sin permiso de edición?).');
    }
    const editor = textarea.closest<HTMLElement>('.taskDetails-textEditor') ?? section;
    const markdown = textarea.value;
    const updated =
      countTasks(markdown) === total ? setTaskState(markdown, index, checked) : null;
    if (updated === null) {
      editor
        .querySelector<HTMLButtonElement>('.taskDetails-editButton--secondary')
        ?.click();
      throw new Error('La descripción ha cambiado; recarga la tarea y vuelve a intentarlo.');
    }
    if (updated !== markdown) setTextareaValue(textarea, updated);
    await nextFrame();
    const save = editor.querySelector<HTMLButtonElement>(
      '.taskDetails-textEditorPrimaryButton',
    );
    if (!save) throw new Error('No se encontró el botón Save.');
    save.click();
  } finally {
    setAutoVisualPaused(false);
    // KanbanFlow re-renders the description after saving.
    window.setTimeout(() => section.classList.remove(SAVING_CLASS), 400);
  }
}

function bindCheckbox(
  description: HTMLElement,
  input: HTMLInputElement,
): void {
  if (bound.has(input)) return;
  bound.add(input);
  input.title = 'Marcar / desmarcar tarea';
  // Clicking the description opens KanbanFlow's editor: keep it closed.
  for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick']) {
    input.addEventListener(type, (e) => e.stopPropagation());
  }
  input.addEventListener('click', (e) => {
    e.stopPropagation();
    if (busy) {
      e.preventDefault();
      return;
    }
    const inputs = decorateTaskItems(description);
    const index = inputs.indexOf(input);
    if (index < 0) return;
    const checked = input.checked;
    syncCheckAttribute(input);
    busy = true;
    saveTaskState(description, index, checked, inputs.length)
      .catch((err: unknown) => {
        input.checked = !checked;
        syncCheckAttribute(input);
        const message = err instanceof Error ? err.message : String(err);
        input.title = message;
        console.warn('[OpoKanbanTools] Task checkbox:', message);
      })
      .finally(() => {
        busy = false;
      });
  });
}

/** Clickable `[ ]` / `[x]` checkboxes in the rendered task description. */
export function mountViewTasks(): () => void {
  const decorate = (descriptions: HTMLElement[]) => {
    for (const description of descriptions) {
      for (const input of decorateTaskItems(description)) {
        bindCheckbox(description, input);
      }
    }
  };
  const unwatch = watchElements(DESCRIPTION_SELECTOR, decorate);

  return () => {
    unwatch();
    // Put the plain-text markers back.
    document
      .querySelectorAll<HTMLElement>(`${DESCRIPTION_SELECTOR} .okt-task-box`)
      .forEach((box) => {
        const input = box.querySelector('input');
        box.replaceWith(document.createTextNode(input?.checked ? '[x] ' : '[ ] '));
      });
  };
}
