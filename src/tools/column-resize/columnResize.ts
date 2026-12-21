import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './columnResize.css?inline';

const HEADER_SELECTOR = 'th.columnHeader[data-columnid]';
const HANDLE_CLASS = 'okt-col-resize';
const RESIZING_ATTR = 'data-okt-col-resizing';
const MIN_WIDTH = 120;
const MAX_WIDTH = 1200;
const KEY_STEP = 20;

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

/**
 * The rules for the stored widths. KanbanFlow's board is a `table-layout:
 * fixed` table at 100% width that shares the space among its columns; once a
 * column has a width the table switches to `max-content`, so every column keeps
 * its own width (columns without one fall back to KanbanFlow's 220 px minimum)
 * and the board scrolls sideways when they add up to more than the window.
 */
function widthCss(widths: Widths): string {
  const ids = Object.keys(widths);
  if (!ids.length) return '';
  const rules = ids.map(
    (id) =>
      `.board-table th.columnHeader[data-columnid="${CSS.escape(id)}"]:not(.column-collapsed) { width: ${widths[id]}px !important; min-width: 0 !important; }`,
  );
  rules.push(
    '.board-table:not(.board-table--allColumnsCollapsed) { width: max-content !important; }',
    '#board-wrapper { overflow-x: auto !important; }',
  );
  return rules.join('\n');
}

/**
 * Lets you resize the board's columns by dragging the right edge of their
 * header. Widths are kept per board in the page's localStorage, so they are
 * back after a reload (and follow in other open tabs). Double-click an edge
 * to go back to KanbanFlow's automatic widths.
 */
export function mountColumnResize(): () => void {
  const removeStyle = mountStyle('column-resize-style', css);
  const widthStyle = document.createElement('style');
  widthStyle.setAttribute('data-okt', 'column-resize-widths');
  (document.head || document.documentElement).appendChild(widthStyle);

  let widths = load();
  const apply = (): void => {
    const text = widthCss(widths);
    if (widthStyle.textContent !== text) widthStyle.textContent = text;
  };
  apply();

  /** Freezes every open column at its current width (first resize on a board). */
  const snapshot = (): void => {
    for (const th of document.querySelectorAll<HTMLElement>(HEADER_SELECTOR)) {
      if (th.classList.contains('column-collapsed')) continue;
      const id = th.dataset.columnid!;
      if (widths[id] === undefined) widths[id] = clamp(th.getBoundingClientRect().width);
    }
  };

  const setWidth = (id: string, width: number, persist: boolean): void => {
    widths = { ...widths, [id]: clamp(width) };
    apply();
    if (persist) save(widths);
  };

  const reset = (): void => {
    widths = {};
    apply();
    save(widths);
  };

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
  };

  const headerOf = (target: EventTarget | null): HTMLElement | null => {
    const handle = (target as Element | null)?.closest?.(`.${HANDLE_CLASS}`);
    return handle?.parentElement?.matches(HEADER_SELECTOR) ? handle.parentElement : null;
  };

  let drag: {
    id: string;
    startX: number;
    startWidth: number;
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
    const id = th.dataset.columnid!;
    const handle = e.target as HTMLElement;
    const startWidth = widths[id] ?? th.getBoundingClientRect().width;
    drag = { id, startX: e.clientX, startWidth, handle, pointerId: e.pointerId, moved: false };
    handle.setPointerCapture(e.pointerId);
    document.documentElement.setAttribute(RESIZING_ATTR, '');
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - drag.startX;
    // A click (or the first half of a double-click) must not freeze the widths.
    if (!drag.moved && Math.abs(dx) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      snapshot();
    }
    setWidth(drag.id, drag.startWidth + dx, false);
  };

  const endDrag = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.handle.hasPointerCapture(e.pointerId)) drag.handle.releasePointerCapture(e.pointerId);
    const { moved } = drag;
    drag = null;
    document.documentElement.removeAttribute(RESIZING_ATTR);
    if (moved) save(widths);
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
    const id = th.dataset.columnid!;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      snapshot();
      const current = widths[id] ?? th.getBoundingClientRect().width;
      setWidth(id, current + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP), true);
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
    unwatch();
    removeStyle();
    widthStyle.remove();
    document.documentElement.removeAttribute(RESIZING_ATTR);
    document.querySelectorAll(`.${HANDLE_CLASS}`).forEach((el) => el.remove());
  };
}
