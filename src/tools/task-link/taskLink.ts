import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import {
  TASK_CLOSE_SELECTOR,
  ensureTaskHeaderButton,
  removeTaskHeaderButtons,
} from '@/src/inject/taskHeader';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import css from './taskLink.css?inline';

/**
 * "Copy link" button next to the open task's close (X) button.
 *
 * The task id is not in the dialog's DOM, so the URL comes from KanbanFlow
 * itself: sidebar "More" → "Task URL" opens a popover with the link in
 * `.taskLinkDialog-url`. Both are opened invisibly (`QUIET_CLASS`), read and
 * closed. Fallback: the task id guessed by the task parser.
 */

export type TaskLinkFormat = 'url' | 'markdown' | 'rich';

export type TaskLinkOptions = {
  format: TaskLinkFormat;
};

const BUTTON_ID = 'task-link';
const QUIET_CLASS = 'okt-quiet-task-link';
const MORE_BUTTON = '.taskDetails-sidebar-moreButton';
const LINK_MENU_ICON = '.menu-wrapper .menu-icon-link';
const MENU_OVERLAY = '.menu-wrapper .menu-overlay';
const LINK_INPUT = '.taskLinkDialog-url';
const LINK_POPOVER_OVERLAY = '.popoverDialog-wrapper:has(.taskLinkDialog) .popoverDialog-overlay';
const TASK_URL_RE = /^https:\/\/kanbanflow\.com\/t\/[A-Za-z0-9]+$/;
const FEEDBACK_MS = 1600;

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const LINK = svg(
  '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
);
const CHECK = svg('<path d="M20 6 9 17l-5-5"/>');
const ERROR = svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');

const TITLE = 'Copiar enlace de la tarea';

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

async function waitFor<T>(find: () => T | null | undefined, timeoutMs = 2000): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = find();
    if (found) return found;
    if (Date.now() > deadline) return null;
    await sleep(40);
  }
}

const escapeKey = () =>
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }),
  );

/** Reads the task URL from KanbanFlow's own "Task URL" popover. */
async function readUrlFromKanbanFlow(wrapper: Element): Promise<string | null> {
  const more = wrapper.querySelector<HTMLElement>(MORE_BUTTON);
  if (!more) return null;
  const root = document.documentElement;
  root.classList.add(QUIET_CLASS);
  try {
    more.click();
    const item = (await waitFor(() => document.querySelector(LINK_MENU_ICON)))?.closest<HTMLElement>(
      '.menu-item',
    );
    if (!item) {
      document.querySelector<HTMLElement>(MENU_OVERLAY)?.click();
      return null;
    }
    item.click();
    const input = await waitFor(() => document.querySelector<HTMLInputElement>(LINK_INPUT));
    const url = input?.value.trim() ?? '';
    // Close the popover (overlay click; Escape only closes the popover, not the task).
    const overlay = document.querySelector<HTMLElement>(LINK_POPOVER_OVERLAY);
    if (overlay) overlay.click();
    else if (input) escapeKey();
    await waitFor(() => !document.querySelector(LINK_INPUT), 500);
    document.querySelector<HTMLElement>(MENU_OVERLAY)?.click();
    return TASK_URL_RE.test(url) ? url : null;
  } finally {
    root.classList.remove(QUIET_CLASS);
  }
}

async function taskUrl(wrapper: Element): Promise<string | null> {
  const url = await readUrlFromKanbanFlow(wrapper).catch(() => null);
  if (url) return url;
  const id = scrapeTaskContext(wrapper).taskId;
  return id ? `https://kanbanflow.com/t/${id}` : null;
}

function taskTitle(wrapper: Element): string {
  return (wrapper.querySelector('.taskDetails-name')?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function copy(text: string, html?: string): Promise<void> {
  try {
    if (html && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    return;
  } catch {
    // Fall back to execCommand (e.g. clipboard permission denied).
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('data-okt', BUTTON_ID);
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  const previous = document.activeElement as HTMLElement | null;
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  previous?.focus?.();
  if (!ok) throw new Error('copy failed');
}

export function mountTaskLink(options: TaskLinkOptions): () => void {
  const removeStyle = mountStyle('task-link-style', css);
  const timers = new WeakMap<HTMLButtonElement, number>();

  const show = (btn: HTMLButtonElement, state: 'idle' | 'busy' | 'done' | 'error', label = TITLE) => {
    btn.dataset.oktState = state;
    btn.innerHTML = state === 'done' ? CHECK : state === 'error' ? ERROR : LINK;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    if (state === 'done' || state === 'error') btn.dataset.oktToast = label;
    else delete btn.dataset.oktToast;
    window.clearTimeout(timers.get(btn));
    if (state === 'done' || state === 'error') {
      timers.set(btn, window.setTimeout(() => show(btn, 'idle'), FEEDBACK_MS));
    }
  };

  const onClick = async (btn: HTMLButtonElement) => {
    if (btn.dataset.oktState === 'busy') return;
    const wrapper = btn.closest('.taskDetails-wrapper') ?? document;
    const scope = wrapper instanceof Document ? document.documentElement : wrapper;
    show(btn, 'busy');
    try {
      const url = await taskUrl(scope);
      if (!url) throw new Error('no url');
      const title = taskTitle(scope);
      if (options.format === 'markdown' && title) {
        await copy(`[${title.replace(/([[\]])/g, '\\$1')}](${url})`);
      } else if (options.format === 'rich' && title) {
        await copy(url, `<a href="${escapeHtml(url)}">${escapeHtml(title)}</a>`);
      } else {
        await copy(url);
      }
      show(btn, 'done', 'Enlace copiado');
    } catch {
      show(btn, 'error', 'No se pudo copiar el enlace');
    }
  };

  const decorate = (closes: HTMLElement[]) => {
    for (const close of closes) {
      ensureTaskHeaderButton(close, BUTTON_ID, 2, (btn) => {
        btn.classList.add('okt-task-link');
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          void onClick(btn);
        });
        show(btn, 'idle');
      });
    }
  };

  const unwatch = watchElements(TASK_CLOSE_SELECTOR, decorate);

  return () => {
    unwatch();
    removeTaskHeaderButtons(BUTTON_ID);
    document.documentElement.classList.remove(QUIET_CLASS);
    removeStyle();
  };
}
