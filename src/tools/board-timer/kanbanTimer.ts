/**
 * Drives KanbanFlow's own timer through its UI (no public API for the live
 * timer). Selectors verified against the live board DOM:
 *
 * - Card:            `.task[data-taskid]`, gains `.task--selectedByTimer`
 *                    when it is the task selected in the timer.
 * - Start:           card context menu → item with `.context-icon-selectInTimer`
 *                    (icon class is language-independent). "Start timer"
 *                    selects the task AND starts it. See findStartMenuItem()
 *                    for the submenu variant.
 * - Running:         `.collapsedTimer--running` (header pill) or
 *                    `.timerHome-stop` (expanded timer panel). The tab title is
 *                    also prefixed with the clock ("00:12 Board – KanbanFlow"),
 *                    but that is only used as an observer trigger.
 * - Stop:            `.collapsedTimer-stop` or `.timerHome-stop`.
 */

export const CARD_SELECTOR = '.task[data-taskid]';

const SELECTED_CARD_SELECTOR = '.task.task--selectedByTimer[data-taskid]';
const RUNNING_SELECTOR = '.collapsedTimer--running, .timerHome-stop';
const STOP_BUTTON_SELECTOR =
  '.collapsedTimer-stop, .timerHome-stop, .expandedTimer button[class*="-stop"]';
/** Opens the expanded timer panel (shortcut icon, or the header pill's chevron). */
const TIMER_SHORTCUT_SELECTOR =
  '.boardHeader-timerShortcut, .collapsedTimer-expand';
const EXPANDED_MINIMIZE_SELECTOR = '.expandedTimer-minimize';
const MENU_WRAPPER_SELECTOR = '.menu-wrapper';
const MENU_OVERLAY_SELECTOR = '.menu-wrapper .menu-overlay';
const START_MENU_ICON_SELECTOR = '.menu-wrapper .context-icon-selectInTimer';
const SUBMENU_ITEM_SELECTOR = ':scope > .menu-list > .menu-item';
const START_LABEL_RE = /start|iniciar|empezar|comenzar|arrancar/i;

/** While set on <html>, the native context menu is invisible (we open it programmatically). */
export const QUIET_MENU_CLASS = 'okt-quiet-menu';

export type TimerState = {
  running: boolean;
  /** Task running on THIS board (null if stopped or running on another board). */
  taskId: string | null;
};

/**
 * Source of truth: timer DOM only. The tab title is NOT used here (a board
 * named e.g. "10:30 Daily" would look like a running clock); the board
 * observer only uses title changes as a trigger to re-read this.
 */
export function readTimerState(): TimerState {
  const running = Boolean(document.querySelector(RUNNING_SELECTOR));
  if (!running) return { running: false, taskId: null };
  const selected = document.querySelector<HTMLElement>(SELECTED_CARD_SELECTOR);
  return { running: true, taskId: selected?.dataset.taskid ?? null };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 4000,
  intervalMs = 80,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(intervalMs);
  }
  return predicate();
}

function findCard(taskId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `${CARD_SELECTOR}[data-taskid="${CSS.escape(taskId)}"]`,
  );
}

function closeContextMenu(): void {
  document.querySelector<HTMLElement>(MENU_OVERLAY_SELECTOR)?.click();
}

function openContextMenu(card: HTMLElement): void {
  const rect = card.getBoundingClientRect();
  card.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 2,
      clientX: rect.left + Math.min(20, rect.width / 2),
      clientY: rect.top + Math.min(10, rect.height / 2),
    }),
  );
}

/**
 * The timer entry of the card context menu comes in two shapes:
 * - plain item "Start timer" (no task selected in the timer, or this task is);
 * - submenu "Timer" → ["Start timer", "Select in timer"] when ANOTHER task is
 *   selected (stopped). The submenu is only rendered on hover, and both
 *   children share the same icon, so "Start timer" is picked as the first one.
 */
async function findStartMenuItem(): Promise<HTMLElement | null> {
  const rootItem = document
    .querySelector(START_MENU_ICON_SELECTOR)
    ?.closest<HTMLElement>('.menu-item');
  if (!rootItem) return null;
  if (!rootItem.classList.contains('menu-item--hasSubMenu')) return rootItem;

  rootItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
  rootItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await waitFor(
    () => Boolean(rootItem.querySelector(SUBMENU_ITEM_SELECTOR)),
    1000,
    40,
  );
  const children = Array.from(
    rootItem.querySelectorAll<HTMLElement>(SUBMENU_ITEM_SELECTOR),
  );
  return (
    children.find((li) => START_LABEL_RE.test(li.textContent ?? '')) ??
    children[0] ??
    null
  );
}

export async function stopTimer(): Promise<void> {
  if (!readTimerState().running) return;

  let stopBtn = document.querySelector<HTMLElement>(STOP_BUTTON_SELECTOR);
  let openedPanel = false;

  // Fallback: neither the header pill nor the panel is rendered → open panel.
  if (!stopBtn) {
    document.querySelector<HTMLElement>(TIMER_SHORTCUT_SELECTOR)?.click();
    openedPanel = true;
    await waitFor(
      () => Boolean(document.querySelector(STOP_BUTTON_SELECTOR)),
      2000,
    );
    stopBtn = document.querySelector<HTMLElement>(STOP_BUTTON_SELECTOR);
  }

  if (!stopBtn) {
    throw new Error('No se encontró el botón Stop del timer de KanbanFlow.');
  }

  stopBtn.click();
  const stopped = await waitFor(() => !readTimerState().running);

  if (openedPanel) {
    document.querySelector<HTMLElement>(EXPANDED_MINIMIZE_SELECTOR)?.click();
  }

  if (!stopped) throw new Error('El timer no se ha parado.');
}

export async function startTimer(taskId: string): Promise<void> {
  const state = readTimerState();
  if (state.running && state.taskId === taskId) return;

  // Timer running on another task (or another board): stop it first so the
  // menu offers a plain "Start timer" for the new task.
  if (state.running) await stopTimer();

  const card = findCard(taskId);
  if (!card) throw new Error('No se encontró la tarjeta en el tablero.');

  const root = document.documentElement;
  root.classList.add(QUIET_MENU_CLASS);
  try {
    openContextMenu(card);
    const menuOpen = await waitFor(
      () => Boolean(document.querySelector(MENU_WRAPPER_SELECTOR)),
      1500,
      40,
    );
    if (!menuOpen) {
      throw new Error('No se pudo abrir el menú contextual de la tarea.');
    }

    const item = await findStartMenuItem();
    if (!item) {
      closeContextMenu();
      throw new Error('El menú de la tarea no tiene la opción "Start timer".');
    }
    item.click();
    // The menu normally closes itself after the click; make sure it does.
    await sleep(50);
    if (document.querySelector(MENU_WRAPPER_SELECTOR)) closeContextMenu();
  } finally {
    root.classList.remove(QUIET_MENU_CLASS);
  }

  const started = await waitFor(() => {
    const next = readTimerState();
    return next.running && next.taskId === taskId;
  });
  if (!started) throw new Error('El timer no ha arrancado.');
}
