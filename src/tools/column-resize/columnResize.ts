import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './columnResize.css?inline';

const HEADER_SELECTOR = 'th.columnHeader[data-columnid]';
const HANDLE_CLASS = 'okt-col-resize';
const RESIZING_ATTR = 'data-okt-col-resizing';
/** Marks the handle of the last open column, which has no neighbour to share with. */
const LAST_ATTR = 'data-okt-col-last';
const MIN_WIDTH = 120;
const MAX_WIDTH = 1200;
const KEY_STEP = 20;

/** Width of each column in px when it was set; in "fill" mode only the ratios matter. */
type Widths = Record<string, number>;

function boardId(): string {
  return location.pathname.match(/\/board\/([^/?#]+)/)?.[1] ?? '';
}

function storageKey(): string {
  return `okt-column-widths:${boardId()}`;
}

function clamp(width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

function load(): Widths {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey()) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: Widths = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) out[id] = clamp(value);
    }
    return out;
  } catch {
    return {};
  }
}

function save(widths: Widths): void {
  try {
    if (Object.keys(widths).length) localStorage.setItem(storageKey(), JSON.stringify(widths));
    else localStorage.removeItem(storageKey());
  } catch {
    /* storage full or blocked: widths still apply until reload */
  }
}

/** Open (not collapsed) column headers, in board order. */
function openHeaders(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(HEADER_SELECTOR)).filter(
    (th) => !th.classList.contains('column-collapsed'),
  );
}

/**
 * KanbanFlow's "fixed columns" board setting: every column is 220 px and the
 * board scrolls sideways. There the widths are plain pixels; otherwise the
 * columns share the window and the widths are kept as proportions.
 */
function isFixedColumnsBoard(): boolean {
  return Boolean(document.querySelector('#board-wrapper.board-wrapper-fixedColumns'));
}

function columnRule(id: string, width: string): string {
  return `.board-table th.columnHeader[data-columnid="${CSS.escape(id)}"]:not(.column-collapsed) { width: ${width} !important; min-width: 0 !important; }`;
}

/**
 * The rules for the stored widths. KanbanFlow's board is a `table-layout:
 * fixed` table at 100% width that shares the space among its columns.
 *
 * - Normal board: every open column gets its share as a percentage (they add
 *   up to 100%), so the board always fills the window and the cards reflow
 *   while you drag. A column without a stored width (new, or just expanded)
 *   gets the average share.
 * - Fixed-columns board: pixel widths and a `max-content` table that scrolls.
 */
function widthCss(widths: Widths): string {
  if (!Object.keys(widths).length) return '';
  const open = openHeaders().map((th) => th.dataset.columnid!);
  if (!open.length) return '';

  if (isFixedColumnsBoard()) {
    return [
      ...open.filter((id) => widths[id] !== undefined).map((id) => columnRule(id, `${widths[id]}px`)),
      '.board-table:not(.board-table--allColumnsCollapsed) { width: max-content !important; }',
    ].join('\n');
  }

  const known = open.map((id) => widths[id]).filter((w): w is number => w !== undefined);
  if (!known.length) return '';
  const average = known.reduce((a, b) => a + b, 0) / known.length;
  const shares = open.map((id) => widths[id] ?? average);
  const total = shares.reduce((a, b) => a + b, 0);
  return open
    .map((id, i) => columnRule(id, `${(((shares[i] ?? average) / total) * 100).toFixed(4)}%`))
    .join('\n');
}

/**
 * Lets you resize the board's columns by dragging the right edge of their
 * header. On a normal board the edge moves width between the column and the
 * next one, so the board keeps filling the window; on a fixed-columns board
 * only the dragged column changes. Widths are kept per board in the page's
 * localStorage, so they are back after a reload (and follow in other open
 * tabs). Double-click an edge to go back to KanbanFlow's automatic widths.
 */
export function mountColumnResize(): () => void {
  const removeStyle = mountStyle('column-resize-style', css);
  const widthStyle = document.createElement('style');
  widthStyle.setAttribute('data-okt', 'column-resize-widths');
  (document.head || document.documentElement).appendChild(widthStyle);

  let widths = load();

  const markLast = (): void => {
    const fill = !isFixedColumnsBoard();
    const open = openHeaders();
    const last = open[open.length - 1];
    for (const th of document.querySelectorAll<HTMLElement>(HEADER_SELECTOR)) {
      const handle = th.querySelector<HTMLElement>(`:scope > .${HANDLE_CLASS}`);
      if (!handle) continue;
      const isLast = fill && th === last;
      if (handle.hasAttribute(LAST_ATTR) !== isLast) handle.toggleAttribute(LAST_ATTR, isLast);
    }
  };

  const apply = (): void => {
    const text = widthCss(widths);
    if (widthStyle.textContent !== text) widthStyle.textContent = text;
    markLast();
  };

  /** Current widths of every open column, measured (start of a resize). */
  const measure = (): Widths => {
    const out: Widths = {};
    for (const th of openHeaders()) out[th.dataset.columnid!] = th.getBoundingClientRect().width;
    return out;
  };

  /** The open column right after `th`, which gives / takes the width. */
  const nextOpen = (th: HTMLElement): HTMLElement | null => {
    const open = openHeaders();
    return open[open.indexOf(th) + 1] ?? null;
  };

  /**
   * Moves the edge after column `id` by `dx` px from the `base` widths. On a
   * normal board the next column absorbs the change (both stay ≥ MIN_WIDTH).
   */
  const resize = (base: Widths, th: HTMLElement, dx: number): void => {
    const id = th.dataset.columnid!;
    const next = isFixedColumnsBoard() ? null : nextOpen(th);
    const out: Widths = { ...widths, ...base };
    const own = base[id] ?? th.getBoundingClientRect().width;
    if (next) {
      const nid = next.dataset.columnid!;
      const pair = own + (base[nid] ?? next.getBoundingClientRect().width);
      const width = Math.min(pair - MIN_WIDTH, Math.max(MIN_WIDTH, own + dx));
      out[id] = width;
      out[nid] = pair - width;
    } else if (isFixedColumnsBoard()) {
      out[id] = clamp(own + dx);
    } else {
      return; // last column of a normal board: nothing to share with
    }
    widths = out;
    apply();
  };

  const persist = (): void => {
    const rounded: Widths = {};
    for (const [id, w] of Object.entries(widths)) rounded[id] = clamp(w);
    save(rounded);
  };

  const reset = (): void => {
    widths = {};
    apply();
    save(widths);
  };

  /** Adds the edge handle to new headers; re-applies when columns change. */
  const decorate = (headers: HTMLElement[]): void => {
    for (const th of headers) {
      if (th.querySelector(`:scope > .${HANDLE_CLASS}`)) continue;
      const handle = document.createElement('div');
      handle.className = HANDLE_CLASS;
      handle.setAttribute('data-okt', 'column-resize');
      handle.setAttribute('role', 'separator');
      handle.setAttribute('aria-orientation', 'vertical');
      handle.setAttribute('aria-label', 'Cambiar el ancho de la columna');
      handle.title = 'Arrastra para cambiar el ancho · doble clic para restablecer todas';
      handle.tabIndex = 0;
      th.appendChild(handle);
    }
    watchHeaderRow();
    apply();
  };

  /** Collapsing / expanding a column only toggles a class: watch for it. */
  let classObserver: MutationObserver | null = null;
  let observedRow: Element | null = null;
  const watchHeaderRow = (): void => {
    const row = document.querySelector(HEADER_SELECTOR)?.parentElement ?? null;
    if (row === observedRow) return;
    classObserver?.disconnect();
    observedRow = row;
    if (!row) return;
    classObserver ??= new MutationObserver(apply);
    classObserver.observe(row, { attributes: true, attributeFilter: ['class'], subtree: true });
    const wrapper = document.querySelector('#board-wrapper');
    if (wrapper) classObserver.observe(wrapper, { attributes: true, attributeFilter: ['class'] });
  };

  const headerOf = (target: EventTarget | null): HTMLElement | null => {
    const handle = (target as Element | null)?.closest?.(`.${HANDLE_CLASS}`);
    return handle?.parentElement?.matches(HEADER_SELECTOR) ? handle.parentElement : null;
  };

  let drag: {
    th: HTMLElement;
    startX: number;
    base: Widths;
    handle: HTMLElement;
    pointerId: number;
    moved: boolean;
  } | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const th = headerOf(e.target);
    if (!th || th.classList.contains('column-collapsed')) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.target as HTMLElement;
    drag = { th, startX: e.clientX, base: measure(), handle, pointerId: e.pointerId, moved: false };
    handle.setPointerCapture(e.pointerId);
    document.documentElement.setAttribute(RESIZING_ATTR, '');
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - drag.startX;
    // A click (or the first half of a double-click) must not freeze the widths.
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    resize(drag.base, drag.th, dx);
  };

  const endDrag = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.handle.hasPointerCapture(e.pointerId)) drag.handle.releasePointerCapture(e.pointerId);
    const { moved } = drag;
    drag = null;
    document.documentElement.removeAttribute(RESIZING_ATTR);
    if (moved) persist();
  };

  /** Keeps KanbanFlow from treating clicks on the edge as header clicks. */
  const swallow = (e: Event): void => {
    if (headerOf(e.target)) e.stopPropagation();
  };

  const onDoubleClick = (e: MouseEvent): void => {
    if (!headerOf(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    reset();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const th = headerOf(e.target);
    if (!th || th.classList.contains('column-collapsed')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      resize(measure(), th, e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP);
      persist();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      reset();
    }
  };

  /** Another tab changed this board's widths. */
  const onStorage = (e: StorageEvent): void => {
    if (e.key !== storageKey() || drag) return;
    widths = load();
    apply();
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('pointerup', endDrag, true);
  document.addEventListener('pointercancel', endDrag, true);
  document.addEventListener('mousedown', swallow, true);
  document.addEventListener('click', swallow, true);
  document.addEventListener('dblclick', onDoubleClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('storage', onStorage);
  const unwatch = watchElements(HEADER_SELECTOR, decorate);
  apply();

  return () => {
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointermove', onPointerMove, true);
    document.removeEventListener('pointerup', endDrag, true);
    document.removeEventListener('pointercancel', endDrag, true);
    document.removeEventListener('mousedown', swallow, true);
    document.removeEventListener('click', swallow, true);
    document.removeEventListener('dblclick', onDoubleClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('storage', onStorage);
    classObserver?.disconnect();
    unwatch();
    removeStyle();
    widthStyle.remove();
    document.documentElement.removeAttribute(RESIZING_ATTR);
    document.querySelectorAll(`.${HANDLE_CLASS}`).forEach((el) => el.remove());
  };
}
