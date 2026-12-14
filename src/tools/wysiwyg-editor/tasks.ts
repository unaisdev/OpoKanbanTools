/**
 * Task list items (`- [ ] todo` / `- [x] done`) as real checkboxes.
 *
 * KanbanFlow renders `[ ]` as plain text; we turn the marker at the start of a
 * list item into a checkbox (`.okt-task-box > input`), both in the visual
 * editor and in the rendered task description.
 */

/** `[ ] ` / `[x] ` at the start of a list item's text. */
const TEXT_MARKER = /^\[([ xX])\][  ]?/;

/** A task list item line in Markdown (outside code fences). */
const MD_TASK = /^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[([ xX])\]/;

export const TASK_BOX_CLASS = 'okt-task-box';
export const TASK_CHECK_CLASS = 'okt-task-check';

/** Writes `value` into a Vue-bound textarea so v-model picks it up. */
export function setTextareaValue(
  textarea: HTMLTextAreaElement,
  value: string,
): void {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )?.set;
  if (setter) setter.call(textarea, value);
  else textarea.value = value;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

export function createTaskBox(checked: boolean): HTMLElement {
  const box = document.createElement('span');
  box.className = TASK_BOX_CLASS;
  box.contentEditable = 'false';
  box.setAttribute('data-okt', 'task-box');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = TASK_CHECK_CLASS;
  input.checked = checked;
  input.toggleAttribute('checked', checked);
  input.setAttribute('aria-label', checked ? 'Tarea hecha' : 'Tarea pendiente');
  box.appendChild(input);
  return box;
}

/** Keeps the `checked` attribute in sync (it survives cloning / innerHTML). */
export function syncCheckAttribute(input: HTMLInputElement): void {
  input.toggleAttribute('checked', input.checked);
  input.setAttribute('aria-label', input.checked ? 'Tarea hecha' : 'Tarea pendiente');
}

/** First text node of `li` that belongs to it (not to a nested list). */
function firstOwnText(li: HTMLElement): Text | null {
  const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('li') !== li) return null;
    if (node.textContent?.trim()) return node as Text;
  }
  return null;
}

export function taskBoxOf(li: HTMLElement): HTMLElement | null {
  const box = li.querySelector<HTMLElement>(`.${TASK_BOX_CLASS}`);
  return box && box.closest('li') === li ? box : null;
}

/**
 * Turns `[ ] ` / `[x] ` text markers at the start of list items under `root`
 * into checkboxes. Idempotent. Returns the task checkboxes in document order.
 */
export function decorateTaskItems(root: HTMLElement): HTMLInputElement[] {
  const inputs: HTMLInputElement[] = [];
  for (const li of Array.from(root.querySelectorAll<HTMLElement>('li'))) {
    let box = taskBoxOf(li);
    if (!box) {
      const text = firstOwnText(li);
      const match = text?.data.trimStart().match(TEXT_MARKER);
      if (!text || !match) continue;
      text.data = text.data.trimStart().slice(match[0].length);
      box = createTaskBox(match[1] !== ' ');
      text.parentNode?.insertBefore(box, text);
    }
    const input = box.querySelector<HTMLInputElement>(`.${TASK_CHECK_CLASS}`);
    if (input) inputs.push(input);
  }
  return inputs;
}

function eachTaskLine(
  markdown: string,
  fn: (line: string, lineIndex: number, taskIndex: number) => void,
): void {
  let inFence = false;
  let taskIndex = 0;
  markdown.split('\n').forEach((line, lineIndex) => {
    if (/^[ \t]*(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && MD_TASK.test(line)) fn(line, lineIndex, taskIndex++);
  });
}

export function countTasks(markdown: string): number {
  let count = 0;
  eachTaskLine(markdown, () => count++);
  return count;
}

/** Sets the `index`-th task of `markdown` to checked / unchecked. */
export function setTaskState(
  markdown: string,
  index: number,
  checked: boolean,
): string | null {
  const lines = markdown.split('\n');
  let found = false;
  eachTaskLine(markdown, (line, lineIndex, taskIndex) => {
    if (taskIndex !== index) return;
    lines[lineIndex] = line.replace(MD_TASK, `$1[${checked ? 'x' : ' '}]`);
    found = true;
  });
  return found ? lines.join('\n') : null;
}
