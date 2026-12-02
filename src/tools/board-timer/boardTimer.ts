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

function asCard(node: Node): HTMLElement | null {
  return node instanceof HTMLElement && node.matches(CARD_SELECTOR)
    ? node
    : null;
}

/**
 * Adds a ▶/■ button to every task card on the board that starts or stops the
 * KanbanFlow timer for that task without opening the task dialog.
 *
 * Rendering is incremental:
 * - new / changed cards are decorated individually (no full board scan);
 * - all buttons are only refreshed when the view key changes (timer state,
 *   busy task, error), so clock ticks and unrelated class changes are cheap.
 */
export function mountBoardTimer({ alwaysVisible }: Options): () => void {
  let disposed = false;
  let busyTaskId: string | null = null;
  let error: { taskId: string; message: string } | null = null;
  let errorTimer: number | undefined;
  let rafId: number | null = null;
  /** Cards to decorate on the next frame. */
  const pendingCards = new Set<HTMLElement>();
  /** Re-read timer state on the next frame and refresh all if it changed. */
  let stateDirty = false;
  /** Force a full scan on the next frame (mount). */
  let fullScan = true;
  let lastViewKey = '';
  let lastState: TimerState = { running: false, taskId: null };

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

  const applyView = (btn: HTMLButtonElement, taskId: string): void => {
    const state = lastState;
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
  };

  /** Ensures the card has an up-to-date button. */
  const decorate = (card: HTMLElement): void => {
    if (!card.isConnected) return;
    const taskId = card.dataset.taskid;
    if (!taskId) return;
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
    applyView(btn, taskId);
  };

  const viewKey = (): string =>
    [
      lastState.running,
      lastState.taskId,
      busyTaskId,
      error?.taskId,
      error?.message,
    ].join('|');

  const render = (): void => {
    rafId = null;
    if (disposed) return;

    if (stateDirty || fullScan) {
      stateDirty = false;
      lastState = readTimerState();
    }

    const key = viewKey();
    if (fullScan || key !== lastViewKey) {
      fullScan = false;
      lastViewKey = key;
      pendingCards.clear();
      document
        .querySelectorAll<HTMLElement>(CARD_SELECTOR)
        .forEach(decorate);
      return;
    }

    for (const card of pendingCards) decorate(card);
    pendingCards.clear();
  };

  const schedule = (): void => {
    if (disposed || rafId !== null) return;
    rafId = requestAnimationFrame(render);
  };

  const markStateDirty = (): void => {
    stateDirty = true;
    schedule();
  };

  const showError = (taskId: string, message: string): void => {
    if (disposed) return;
    error = { taskId, message };
    window.clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => {
      if (disposed) return;
      error = null;
      schedule();
    }, ERROR_MS);
  };

  async function toggle(taskId: string): Promise<void> {
    if (disposed || busyTaskId) return;
    busyTaskId = taskId;
    error = null;
    markStateDirty();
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
      markStateDirty();
    }
  }

  const isOwnNode = (node: Node): boolean =>
    node instanceof Element &&
    (node.hasAttribute(BTN_ATTR) || Boolean(node.closest(`[${BTN_ATTR}]`)));

  const collectCards = (node: Node): void => {
    if (!(node instanceof HTMLElement) || isOwnNode(node)) return;
    const card = asCard(node);
    if (card) {
      pendingCards.add(card);
      return;
    }
    node
      .querySelectorAll<HTMLElement>(CARD_SELECTOR)
      .forEach((card) => pendingCards.add(card));
  };

  const observer = new MutationObserver((mutations) => {
    let touched = false;
    for (const m of mutations) {
      if (m.type === 'attributes') {
        if (isOwnNode(m.target)) continue;
        // Timer state lives in classes (card selection, header pill, panel).
        stateDirty = true;
        const card = asCard(m.target);
        if (m.attributeName === 'data-taskid' && card) pendingCards.add(card);
        touched = true;
        continue;
      }

      if (m.type === 'characterData') {
        // Title clock tick: only a trigger, state is re-read from the DOM.
        stateDirty = true;
        touched = true;
        continue;
      }

      // childList
      if (isOwnNode(m.target)) continue;
      for (const n of m.addedNodes) collectCards(n);
      const parentCard = asCard(m.target);
      for (const n of m.removedNodes) {
        // KanbanFlow re-rendered a card and dropped our button: re-add it.
        if (parentCard && isOwnNode(n)) pendingCards.add(parentCard);
      }
      stateDirty = true;
      touched = true;
    }
    if (touched) schedule();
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
    disposed = true;
    observer.disconnect();
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    window.clearTimeout(errorTimer);
    pendingCards.clear();
    root.classList.remove(ALWAYS_VISIBLE_CLASS);
    document.querySelectorAll(`[${BTN_ATTR}]`).forEach((el) => el.remove());
  };
}
