import {
  CARD_SELECTOR,
  readTimerState,
  startTimer,
  stopTimer,
  type TimerState,
} from './kanbanTimer';

const BTN_ATTR = 'data-okt-board-timer';
const ALWAYS_VISIBLE_CLASS = 'okt-board-timer-always';
const ERROR_MS = 3500;

const PLAY_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .92.5l7.3-4.8a.6.6 0 0 0 0-1L5.92 2.7A.6.6 0 0 0 5 3.2z"/></svg>`;
const STOP_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/></svg>`;

type Options = {
  alwaysVisible: boolean;
};

type ButtonView = 'idle' | 'running';

/**
 * Adds a ▶/■ button to every task card on the board that starts or stops the
 * KanbanFlow timer for that task without opening the task dialog.
 */
export function mountBoardTimer({ alwaysVisible }: Options): () => void {
  let busyTaskId: string | null = null;
  let error: { taskId: string; message: string } | null = null;
  let errorTimer: number | undefined;
  let scheduled = false;

  const root = document.documentElement;
  root.classList.toggle(ALWAYS_VISIBLE_CLASS, alwaysVisible);

  const createButton = (taskId: string): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'okt-board-timer';
    btn.setAttribute(BTN_ATTR, taskId);
    btn.setAttribute('data-okt', 'board-timer');

    // Keep KanbanFlow from opening the task / starting a drag.
    const swallow = (e: Event) => e.stopPropagation();
    for (const type of [
      'mousedown',
      'mouseup',
      'pointerdown',
      'pointerup',
      'touchstart',
      'dblclick',
      'contextmenu',
    ]) {
      btn.addEventListener(type, swallow);
    }
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void toggle(btn.getAttribute(BTN_ATTR) ?? taskId);
    });
    return btn;
  };

  const applyView = (
    btn: HTMLButtonElement,
    taskId: string,
    state: TimerState,
  ): void => {
    const view: ButtonView = state.taskId === taskId ? 'running' : 'idle';
    const busy = busyTaskId !== null;
    const isBusyHere = busyTaskId === taskId;
    const errorHere = error?.taskId === taskId ? error.message : null;

    const label = errorHere
      ? errorHere
      : isBusyHere
        ? 'Actualizando timer…'
        : view === 'running'
          ? 'Parar timer'
          : state.running
            ? 'Iniciar timer en esta tarea (para el actual)'
            : 'Iniciar timer';

    if (btn.dataset.view !== view) {
      btn.dataset.view = view;
      btn.innerHTML = view === 'running' ? STOP_ICON : PLAY_ICON;
    }
    btn.classList.toggle('okt-board-timer--running', view === 'running');
    btn.classList.toggle('okt-board-timer--busy', isBusyHere);
    btn.classList.toggle('okt-board-timer--error', Boolean(errorHere));
    if (btn.disabled !== busy) btn.disabled = busy;
    if (btn.title !== label) btn.title = label;
    if (btn.getAttribute('aria-label') !== label) {
      btn.setAttribute('aria-label', label);
    }

    // Reserve room for the always-visible stop button on the running card.
    btn.parentElement?.classList.toggle(
      'okt-board-timer-card--running',
      view === 'running',
    );
  };

  const render = (): void => {
    scheduled = false;
    const state = readTimerState();
    const cards = document.querySelectorAll<HTMLElement>(CARD_SELECTOR);
    for (const card of cards) {
      const taskId = card.dataset.taskid;
      if (!taskId) continue;
      let btn = card.querySelector<HTMLButtonElement>(
        `:scope > button[${BTN_ATTR}]`,
      );
      if (!btn) {
        btn = createButton(taskId);
        card.appendChild(btn);
      } else if (btn.getAttribute(BTN_ATTR) !== taskId) {
        // Card element reused by KanbanFlow for another task.
        btn.setAttribute(BTN_ATTR, taskId);
      }
      applyView(btn, taskId, state);
    }
  };

  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(render);
  };

  const showError = (taskId: string, message: string): void => {
    error = { taskId, message };
    window.clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => {
      error = null;
      schedule();
    }, ERROR_MS);
  };

  async function toggle(taskId: string): Promise<void> {
    if (busyTaskId) return;
    busyTaskId = taskId;
    error = null;
    schedule();
    try {
      const state = readTimerState();
      if (state.running && state.taskId === taskId) {
        await stopTimer();
      } else {
        await startTimer(taskId);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo cambiar el timer.';
      console.warn('[OpoKanbanTools] board timer:', err);
      showError(taskId, message);
    } finally {
      busyTaskId = null;
      schedule();
    }
  }

  const isOwnNode = (node: Node): boolean =>
    node instanceof Element &&
    (node.hasAttribute(BTN_ATTR) || Boolean(node.closest(`[${BTN_ATTR}]`)));

  const observer = new MutationObserver((mutations) => {
    const relevant = mutations.some((m) => {
      if (isOwnNode(m.target)) return false;
      if (m.type === 'attributes') return true;
      if (m.type === 'characterData') return true;
      for (const n of m.addedNodes) if (!isOwnNode(n)) return true;
      for (const n of m.removedNodes) if (!isOwnNode(n)) return true;
      return false;
    });
    if (relevant) schedule();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'data-taskid'],
  });
  // Tab title carries the running clock — catches timer changes made elsewhere.
  const titleEl = document.querySelector('title');
  if (titleEl) {
    observer.observe(titleEl, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  schedule();

  return () => {
    observer.disconnect();
    window.clearTimeout(errorTimer);
    root.classList.remove(ALWAYS_VISIBLE_CLASS);
    document
      .querySelectorAll(`[${BTN_ATTR}]`)
      .forEach((el) => el.remove());
    document
      .querySelectorAll('.okt-board-timer-card--running')
      .forEach((el) => el.classList.remove('okt-board-timer-card--running'));
  };
}
