import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './taskExpand.css?inline';

/**
 * "Expand" button next to the open task's close (X) button: makes the task
 * dialog wider (and optionally shows the full description). The state lives
 * on `<html>` so it carries over to the next task opened.
 */

export type TaskExpandOptions = {
  size: 'wide' | 'xl' | 'max';
  fullDescription: boolean;
  remember: boolean;
};

const CLOSE_SELECTOR = '.taskDetails-close';
const STATE_ATTR = 'data-okt-task-wide';
const STORAGE_KEY = 'okt-task-expanded';

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const EXPAND = svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>');
const COLLAPSE = svg('<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>');

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function store(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    // Not remembered.
  }
}

export function mountTaskExpand(options: TaskExpandOptions): () => void {
  const removeStyle = mountStyle('task-expand-style', css);
  const root = document.documentElement;
  root.setAttribute('data-okt-task-size', options.size);
  root.toggleAttribute('data-okt-task-fulldesc', options.fullDescription);

  let expanded = options.remember && readStored();
  const buttons = new Set<HTMLButtonElement>();

  const render = () => {
    root.toggleAttribute(STATE_ATTR, expanded);
    for (const btn of buttons) {
      if (!btn.isConnected) {
        buttons.delete(btn);
        continue;
      }
      btn.innerHTML = expanded ? COLLAPSE : EXPAND;
      btn.title = expanded ? 'Reducir la tarea' : 'Ampliar la tarea';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(expanded));
    }
  };

  const toggle = () => {
    expanded = !expanded;
    if (options.remember) store(expanded);
    render();
  };

  /** Puts the button just left of the close button, same size and top. */
  const position = (btn: HTMLButtonElement, close: HTMLElement) => {
    const style = getComputedStyle(close);
    const right = parseFloat(style.right) || 5;
    const width = close.offsetWidth || 30;
    btn.style.top = style.top;
    btn.style.right = `${right + width + 4}px`;
    btn.style.width = `${width}px`;
    btn.style.height = `${close.offsetHeight || 30}px`;
  };

  const decorate = (closes: HTMLElement[]) => {
    for (const close of closes) {
      let btn = close.previousElementSibling as HTMLButtonElement | null;
      if (!btn?.classList.contains('okt-task-expand')) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'okt-task-expand';
        btn.setAttribute('data-okt', 'task-expand');
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        });
        close.before(btn);
        buttons.add(btn);
      }
      position(btn, close);
    }
    render();
  };

  const unwatch = watchElements(CLOSE_SELECTOR, decorate);
  render();

  return () => {
    unwatch();
    for (const btn of document.querySelectorAll('.okt-task-expand')) btn.remove();
    root.removeAttribute(STATE_ATTR);
    root.removeAttribute('data-okt-task-size');
    root.removeAttribute('data-okt-task-fulldesc');
    removeStyle();
  };
}
