import { normalizeHex } from '@/src/core/color';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './labelColors.css?inline';

const LABEL_SELECTOR = '.task-label, .taskDetails-labels-item';
const COLOR_VAR = '--okt-label-c';
const ATTR = 'data-okt-label';
const KIND_ATTR = 'data-okt-label-kind';
const ROW_SELECTOR = '.task .task-labels';
const ROW_ROOT_ATTR = 'data-okt-labels-row';
/** Which edges of a one-row label strip hide labels: start | end | both. */
const FADE_ATTR = 'data-okt-fade';

/** Hues picked to stay distinct and readable on light and dark cards. */
const PALETTE = [
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#10b981',
  '#06b6d4',
  '#eab308',
  '#ef4444',
  '#6366f1',
  '#14b8a6',
  '#a855f7',
  '#84cc16',
];

export type LabelColorsOptions = {
  /** Explicit colors by key (prefix before `:` or full label), lowercase. */
  mapping: Map<string, string>;
  /** Numeric labels (`22`, `23`…) rendered as sprint tags. */
  sprintNumbers: boolean;
  /** Card labels in one row that scrolls sideways instead of wrapping. */
  singleRow: boolean;
};

/** `pr=#3b82f6, tp: #8b5cf6` → Map { pr → #3b82f6, tp → #8b5cf6 }. */
export function parseMapping(text: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof text !== 'string') return map;
  for (const entry of text.split(/[,;\n]/)) {
    const m = /^\s*([^=]+?)\s*[=]\s*(#?[0-9a-f]{3,6})\s*$/i.exec(entry);
    const hex = m?.[2] ? normalizeHex(m[2]) : null;
    if (m?.[1] && hex) map.set(m[1].toLowerCase(), hex);
  }
  return map;
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Group key of a label: the prefix before `:` (`tp:us` → `tp`) or the name. */
export function labelKey(name: string): string {
  const prefix = name.split(':')[0]?.trim();
  return (prefix || name).toLowerCase();
}

function labelText(el: HTMLElement): string {
  // Dialog items may contain a remove button; the first text node is the name.
  const text = Array.from(el.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();
  return text || (el.textContent ?? '').trim();
}

/**
 * Colors KanbanFlow labels by their prefix (`tp:us`, `tp:bug` share a color),
 * on cards and in the task dialog. Labels KanbanFlow already colors inline
 * are left alone.
 */
export function mountLabelColors({
  mapping,
  sprintNumbers,
  singleRow,
}: LabelColorsOptions): () => void {
  const removeStyle = mountStyle('label-colors-style', css);

  const decorate = (el: HTMLElement): void => {
    if (el.style.backgroundColor) return;
    const name = labelText(el);
    if (!name) return;

    if (sprintNumbers && /^\d+$/.test(name)) {
      if (el.getAttribute(KIND_ATTR) !== 'sprint') {
        el.setAttribute(KIND_ATTR, 'sprint');
        el.removeAttribute(ATTR);
        el.style.removeProperty(COLOR_VAR);
      }
      return;
    }

    const key = labelKey(name);
    const color =
      mapping.get(name.toLowerCase()) ??
      mapping.get(key) ??
      PALETTE[hash(key) % PALETTE.length]!;
    if (el.getAttribute(ATTR) !== key) el.setAttribute(ATTR, key);
    if (el.hasAttribute(KIND_ATTR)) el.removeAttribute(KIND_ATTR);
    if (el.style.getPropertyValue(COLOR_VAR) !== color) {
      el.style.setProperty(COLOR_VAR, color);
    }
  };

  const unwatch = watchElements(LABEL_SELECTOR, (els) => els.forEach(decorate));
  const unwatchRows = singleRow ? mountSingleRow() : () => {};

  return () => {
    unwatch();
    unwatchRows();
    removeStyle();
    document
      .querySelectorAll<HTMLElement>(`[${ATTR}], [${KIND_ATTR}]`)
      .forEach((el) => {
        el.removeAttribute(ATTR);
        el.removeAttribute(KIND_ATTR);
        el.style.removeProperty(COLOR_VAR);
      });
  };
}

/**
 * One-row card labels: the strip scrolls sideways (trackpad, Shift + wheel)
 * and fades on the edges that hide labels.
 */
function mountSingleRow(): () => void {
  const root = document.documentElement;
  root.setAttribute(ROW_ROOT_ATTR, '');

  const updateFade = (row: HTMLElement): void => {
    const max = row.scrollWidth - row.clientWidth;
    const start = row.scrollLeft > 1;
    const end = max > 1 && row.scrollLeft < max - 1;
    const fade = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    if ((row.getAttribute(FADE_ATTR) ?? '') === fade) return;
    if (fade) row.setAttribute(FADE_ATTR, fade);
    else row.removeAttribute(FADE_ATTR);
  };

  const updateAll = (): void =>
    document.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach(updateFade);

  // `scroll` does not bubble: listen in the capture phase.
  const onScroll = (e: Event): void => {
    const target = e.target;
    if (target instanceof HTMLElement && target.matches(ROW_SELECTOR)) {
      updateFade(target);
    }
  };

  let resizeFrame = 0;
  const onResize = (): void => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(updateAll);
  };

  const unwatch = watchElements(ROW_SELECTOR, (rows) => rows.forEach(updateFade));
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);

  return () => {
    unwatch();
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
    cancelAnimationFrame(resizeFrame);
    root.removeAttribute(ROW_ROOT_ATTR);
    document
      .querySelectorAll(`[${FADE_ATTR}]`)
      .forEach((el) => el.removeAttribute(FADE_ATTR));
  };
}
