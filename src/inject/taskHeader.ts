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
/** Space between the title and the leftmost header button. */
const TITLE_GAP = 8;
const TITLE_PAD_VAR = '--okt-task-name-pad';
const TITLE_PAD_H_VAR = '--okt-task-name-pad-h';
const TITLE_PAD_ATTR = 'data-okt-headbtns';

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
  reserveTitleSpace(close, buttons.length ? right + (width + GAP) * buttons.length + width : 0);
}

/**
 * The title shares its container with the absolutely positioned buttons:
 * its first lines wrap before the leftmost one (a float, see styles.css). `rowWidth` is measured from the
 * container's right edge; the container's own right padding already counts.
 */
function reserveTitleSpace(close: HTMLElement, rowWidth: number): void {
  const parent = close.parentElement;
  if (!parent) return;
  if (!rowWidth) {
    parent.removeAttribute(TITLE_PAD_ATTR);
    parent.style.removeProperty(TITLE_PAD_VAR);
    parent.style.removeProperty(TITLE_PAD_H_VAR);
    return;
  }
  // How far the button row reaches into the title (CSS falls back to 1 line).
  const title = parent.querySelector<HTMLElement>('.taskDetails-name');
  const top = title?.getBoundingClientRect().top ?? 0;
  const overlap = Math.ceil(close.getBoundingClientRect().bottom - top);
  if (title?.offsetHeight && overlap > 0) parent.style.setProperty(TITLE_PAD_H_VAR, `${overlap}px`);
  else parent.style.removeProperty(TITLE_PAD_H_VAR);
  const own = parseFloat(getComputedStyle(parent).paddingRight) || 0;
  const pad = `${Math.max(0, Math.ceil(rowWidth + TITLE_GAP - own))}px`;
  if (parent.style.getPropertyValue(TITLE_PAD_VAR) !== pad) {
    parent.style.setProperty(TITLE_PAD_VAR, pad);
  }
  if (!parent.hasAttribute(TITLE_PAD_ATTR)) parent.setAttribute(TITLE_PAD_ATTR, '');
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
