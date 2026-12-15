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
 * dialog wider (and optionally shows the full description). A second button
 * (or Alt+Shift+F) puts the task in full screen: the whole window but the
 * side buttons' strip. The state lives on `<html>` so it carries over to the
 * next task opened.
 */

export type TaskExpandOptions = {
  size: 'wide' | 'xl' | 'max' | 'custom';
  /** CSS width for `custom` (`1100px` or `85vw`), from `parseTaskWidth`. */
  customWidth: string | null;
  fullDescription: boolean;
  remember: boolean;
  /** Full-screen button and Alt+Shift+F. */
  fullscreen: boolean;
};

const BUTTON_ID = 'task-expand';
const STATE_ATTR = 'data-okt-task-wide';
const STORAGE_KEY = 'okt-task-expanded';
const FULL_BUTTON_ID = 'task-fullscreen';
const FULL_ATTR = 'data-okt-task-full';
const FULL_STORAGE_KEY = 'okt-task-fullscreen';

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const EXPAND = svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>');
const COLLAPSE = svg('<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>');
const FULL_ON = svg('<path d="M3 8V5a2 2 0 0 1 2-2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/>');
const FULL_OFF = svg('<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>');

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

function readStored(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function store(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // Not remembered.
  }
}

function isEditable(target: EventTarget | null): boolean {
  return Boolean(
    (target as HTMLElement | null)?.closest?.(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
    ),
  );
}

export function mountTaskExpand(options: TaskExpandOptions): () => void {
  const removeStyle = mountStyle('task-expand-style', css);
  const root = document.documentElement;
  const custom = options.size === 'custom' ? options.customWidth : null;
  root.setAttribute('data-okt-task-size', options.size === 'custom' && !custom ? 'xl' : options.size);
  if (custom) root.style.setProperty('--okt-task-custom-w', custom);
  root.toggleAttribute('data-okt-task-fulldesc', options.fullDescription);

  let expanded = options.remember && readStored(STORAGE_KEY);
  let full = options.fullscreen && options.remember && readStored(FULL_STORAGE_KEY);
  const buttons = new Set<HTMLButtonElement>();
  const fullButtons = new Set<HTMLButtonElement>();

  const render = () => {
    root.toggleAttribute(STATE_ATTR, expanded);
    root.toggleAttribute(FULL_ATTR, full);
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
    for (const btn of fullButtons) {
      if (!btn.isConnected) {
        fullButtons.delete(btn);
        continue;
      }
      btn.innerHTML = full ? FULL_OFF : FULL_ON;
      btn.title = full
        ? 'Salir de pantalla completa (Alt+Mayús+F)'
        : 'Pantalla completa (Alt+Mayús+F)';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(full));
    }
    // The dialog's padding changes with its size: re-fit the title.
    document
      .querySelectorAll<HTMLElement>(TASK_CLOSE_SELECTOR)
      .forEach(layoutTaskHeaderButtons);
  };

  const toggle = () => {
    expanded = !expanded;
    if (options.remember) store(STORAGE_KEY, expanded);
    render();
  };

  const toggleFull = () => {
    full = !full;
    if (options.remember) store(FULL_STORAGE_KEY, full);
    render();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyF' || !e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey) return;
    if (isEditable(e.target) || !document.querySelector(TASK_CLOSE_SELECTOR)) return;
    e.preventDefault();
    toggleFull();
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
      if (options.fullscreen) {
        const fullBtn = ensureTaskHeaderButton(close, FULL_BUTTON_ID, 0.5, (created) => {
          created.classList.add('okt-task-fullscreen');
          created.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleFull();
          });
        });
        fullButtons.add(fullBtn);
      }
    }
    render();
  };

  const unwatch = watchElements(TASK_CLOSE_SELECTOR, decorate);
  if (options.fullscreen) document.addEventListener('keydown', onKey);
  render();

  return () => {
    unwatch();
    document.removeEventListener('keydown', onKey);
    removeTaskHeaderButtons(BUTTON_ID);
    removeTaskHeaderButtons(FULL_BUTTON_ID);
    root.removeAttribute(STATE_ATTR);
    root.removeAttribute(FULL_ATTR);
    root.removeAttribute('data-okt-task-size');
    root.removeAttribute('data-okt-task-fulldesc');
    root.style.removeProperty('--okt-task-custom-w');
    removeStyle();
  };
}
