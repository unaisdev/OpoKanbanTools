/**
 * Small round buttons that tools add next to the open task's close (X)
 * button (expand, copy link…). Each button is absolutely positioned like the
 * close button; `order` decides the slot (1 = right next to the X), and the
 * row is re-laid out whenever a tool adds or removes one, so tools can mount
 * in any order. Base styles: `.okt-task-headbtn` in `inject/styles.css`.
 */

export const TASK_CLOSE_SELECTOR = '.taskDetails-close';

const BTN_CLASS = 'okt-task-headbtn';
const GAP = 4;

function buttonsNextTo(close: HTMLElement): HTMLButtonElement[] {
  const parent = close.parentElement;
  if (!parent) return [];
  return Array.from(parent.querySelectorAll<HTMLButtonElement>(`:scope > .${BTN_CLASS}`));
}

/** Places every header button left of `close`, sorted by `data-okt-order`. */
export function layoutTaskHeaderButtons(close: HTMLElement): void {
  const style = getComputedStyle(close);
  const right = parseFloat(style.right) || 5;
  const width = close.offsetWidth || 30;
  const height = close.offsetHeight || 30;
  const buttons = buttonsNextTo(close).sort(
    (a, b) => Number(a.dataset.oktOrder ?? 0) - Number(b.dataset.oktOrder ?? 0),
  );
  buttons.forEach((btn, i) => {
    btn.style.top = style.top;
    btn.style.right = `${right + (width + GAP) * (i + 1)}px`;
    btn.style.width = `${width}px`;
    btn.style.height = `${height}px`;
  });
}

/**
 * Returns this tool's button next to `close`, creating it (via `create`) the
 * first time, and lays out the row.
 */
export function ensureTaskHeaderButton(
  close: HTMLElement,
  id: string,
  order: number,
  create: (btn: HTMLButtonElement) => void,
): HTMLButtonElement {
  let btn = buttonsNextTo(close).find((b) => b.getAttribute('data-okt') === id);
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.setAttribute('data-okt', id);
    btn.dataset.oktOrder = String(order);
    create(btn);
    close.before(btn);
  }
  layoutTaskHeaderButtons(close);
  return btn;
}

/** Removes this tool's buttons and closes the gaps they leave. */
export function removeTaskHeaderButtons(id: string): void {
  for (const btn of document.querySelectorAll(`.${BTN_CLASS}[data-okt="${id}"]`)) {
    btn.remove();
  }
  for (const close of document.querySelectorAll<HTMLElement>(TASK_CLOSE_SELECTOR)) {
    layoutTaskHeaderButtons(close);
  }
}
