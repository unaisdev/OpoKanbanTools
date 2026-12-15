import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import {
  TASK_CLOSE_SELECTOR,
  ensureTaskHeaderButton,
  layoutTaskHeaderButtons,
  removeTaskHeaderButtons,
} from '@/src/inject/taskHeader';
import css from './taskExpand.css?inline';

/**
 * "Expand" button next to the open task's close (X) button: makes the task
 * dialog wider (and optionally shows the full description). The state lives
 * on `<html>` so it carries over to the next task opened.
 */

export type TaskExpandOptions = {
  size: 'wide' | 'xl' | 'max' | 'custom';
  /** CSS width for `custom` (`1100px` or `85vw`), from `parseTaskWidth`. */
  customWidth: string | null;
  fullDescription: boolean;
  remember: boolean;
};

const BUTTON_ID = 'task-expand';
const STATE_ATTR = 'data-okt-task-wide';
const STORAGE_KEY = 'okt-task-expanded';

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const EXPAND = svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>');
const COLLAPSE = svg('<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>');

const MIN_PX = 600;
const MAX_PX = 5000;

/**
 * Width typed in Options: `1100`, `1100px`, `85%` or `85vw` (a share of the
 * window). Returns a CSS length, or null when it is empty or not valid.
 * Pixels below KanbanFlow's 600px or percentages outside 30–100 are refused.
 */
export function parseTaskWidth(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(px|%|vw)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (m[2] === '%' || m[2] === 'vw') return n >= 30 && n <= 100 ? `${n}vw` : null;
  return n >= MIN_PX && n <= MAX_PX ? `${Math.round(n)}px` : null;
}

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
  const custom = options.size === 'custom' ? options.customWidth : null;
  root.setAttribute('data-okt-task-size', options.size === 'custom' && !custom ? 'xl' : options.size);
  if (custom) root.style.setProperty('--okt-task-custom-w', custom);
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
    // The dialog's padding changes with its size: re-fit the title.
    document
      .querySelectorAll<HTMLElement>(TASK_CLOSE_SELECTOR)
      .forEach(layoutTaskHeaderButtons);
  };

  const toggle = () => {
    expanded = !expanded;
    if (options.remember) store(expanded);
    render();
  };

  const decorate = (closes: HTMLElement[]) => {
    for (const close of closes) {
      const btn = ensureTaskHeaderButton(close, BUTTON_ID, 1, (created) => {
        created.classList.add('okt-task-expand');
        created.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        });
      });
      buttons.add(btn);
    }
    render();
  };

  const unwatch = watchElements(TASK_CLOSE_SELECTOR, decorate);
  render();

  return () => {
    unwatch();
    removeTaskHeaderButtons(BUTTON_ID);
    root.removeAttribute(STATE_ATTR);
    root.removeAttribute('data-okt-task-size');
    root.removeAttribute('data-okt-task-fulldesc');
    root.style.removeProperty('--okt-task-custom-w');
    removeStyle();
  };
}
