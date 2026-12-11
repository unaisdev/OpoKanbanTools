import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import css from './collapsibleSections.css?inline';

const DESCRIPTION_SELECTOR = '.taskDetails-description.markdown';
const COMMENT_SELECTOR = '.taskDetails-commentText.markdown';
const HEADING_ATTR = 'data-okt-fold';
const HIDDEN_ATTR = 'data-okt-fold-hidden';
const COUNT_ATTR = 'data-okt-fold-count';
const ROOT_ATTR = 'data-okt-fold-root';
const FITS_ATTR = 'data-okt-fold-fits';
const STORAGE_PREFIX = 'okt-fold:';
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
/** Level given to a paragraph that is only bold text (below H3). */
const BOLD_LEVEL = 4;

export type CollapsibleSectionsOptions = {
  /** Paragraphs made only of bold text also fold what follows them. */
  bold: boolean;
  /** Also in comments, not only in the description. */
  comments: boolean;
  /** Sections start folded until opened. */
  startCollapsed: boolean;
  /** Keep folded / unfolded choices per task in this browser. */
  remember: boolean;
};

/** Folded state per heading key, per container ("description" or a comment). */
type TaskState = Record<string, Record<string, boolean>>;

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function clean(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/** Heading level of a direct child of the rendered Markdown, or 0. */
function levelOf(el: Element, bold: boolean): number {
  const tag = el.tagName;
  if (tag === 'H1') return 1;
  if (tag === 'H2') return 2;
  if (tag === 'H3') return 3;
  if (!bold || tag !== 'P') return 0;
  // A paragraph that is a single <strong>/<b>: "**Contexto**" used as a title.
  const nodes = Array.from(el.childNodes).filter(
    (n) =>
      !(n instanceof Element && n.hasAttribute('data-okt')) &&
      !(n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()),
  );
  if (nodes.length !== 1) return 0;
  const only = nodes[0];
  if (!(only instanceof HTMLElement) || !['STRONG', 'B'].includes(only.tagName)) return 0;
  return clean(only.textContent) ? BOLD_LEVEL : 0;
}

function headingText(heading: Element): string {
  return clean(
    Array.from(heading.childNodes)
      .filter((n) => !(n instanceof Element && n.hasAttribute('data-okt')))
      .map((n) => n.textContent ?? '')
      .join(''),
  );
}

function createToggle(): HTMLElement {
  const btn = document.createElement('span');
  btn.className = 'okt-fold__toggle';
  btn.setAttribute('data-okt', 'fold');
  btn.setAttribute('aria-hidden', 'true');
  return btn;
}

/**
 * Collapsible sections in a task: H1, H2, H3 (and paragraphs that are only
 * bold text) fold everything below them up to the next heading of the same
 * or a higher level. Purely visual: the Markdown is never touched.
 */
export function mountCollapsibleSections(options: CollapsibleSectionsOptions): () => void {
  const removeStyle = mountStyle('collapsible-sections-style', css);
  const memory = new Map<string, TaskState>();
  const selector = options.comments
    ? `${DESCRIPTION_SELECTOR}, ${COMMENT_SELECTOR}`
    : DESCRIPTION_SELECTOR;

  const taskKeyOf = (root: HTMLElement): string | null => {
    const details = root.closest<HTMLElement>('.taskDetails') ?? document;
    const context = scrapeTaskContext(details);
    return context.taskId ?? (context.title ? `t:${hash(context.title)}` : null);
  };

  const containerKeyOf = (root: HTMLElement): string =>
    root.matches(DESCRIPTION_SELECTOR) ? 'description' : `c:${hash(clean(root.textContent))}`;

  const load = (taskKey: string): TaskState => {
    const cached = memory.get(taskKey);
    if (cached) return cached;
    let state: TaskState = {};
    if (options.remember) {
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + taskKey);
        const parsed = raw ? (JSON.parse(raw) as { t: number; s: TaskState }) : null;
        if (parsed && Date.now() - parsed.t <= MAX_AGE_MS) state = parsed.s ?? {};
      } catch {
        // Corrupt entry: start over.
      }
    }
    memory.set(taskKey, state);
    return state;
  };

  const save = (taskKey: string, state: TaskState): void => {
    memory.set(taskKey, state);
    if (!options.remember) return;
    try {
      const empty = Object.values(state).every((c) => !Object.keys(c).length);
      if (empty) localStorage.removeItem(STORAGE_PREFIX + taskKey);
      else localStorage.setItem(STORAGE_PREFIX + taskKey, JSON.stringify({ t: Date.now(), s: state }));
    } catch {
      // Storage full or blocked: the in-memory state still works.
    }
  };

  const pruneStorage = (): void => {
    try {
      const now = Date.now();
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (!key?.startsWith(STORAGE_PREFIX)) continue;
        try {
          const { t } = JSON.parse(localStorage.getItem(key) ?? '') as { t: number };
          if (!(now - t <= MAX_AGE_MS)) localStorage.removeItem(key);
        } catch {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // No storage access.
    }
  };

  /** Headings of `root` with a stable key: "level:text:nth". */
  const headingsOf = (root: HTMLElement) => {
    const seen = new Map<string, number>();
    const result: Array<{ el: HTMLElement; level: number; key: string }> = [];
    for (const child of Array.from(root.children)) {
      if (!(child instanceof HTMLElement)) continue;
      const level = levelOf(child, options.bold);
      if (!level) continue;
      const base = `${level}:${headingText(child)}`;
      const nth = seen.get(base) ?? 0;
      seen.set(base, nth + 1);
      result.push({ el: child, level, key: `${base}:${nth}` });
    }
    return result;
  };

  /** Applies the folded state of every heading to the children of `root`. */
  const layout = (root: HTMLElement): void => {
    const stack: Array<{ level: number; folded: boolean; count: number; el: HTMLElement }> = [];
    const closeUpTo = (level: number) => {
      while (stack.length && stack[stack.length - 1]!.level >= level) {
        const done = stack.pop()!;
        const text = done.folded && done.count ? String(done.count) : null;
        if (done.el.getAttribute(COUNT_ATTR) !== text) {
          if (text) done.el.setAttribute(COUNT_ATTR, text);
          else done.el.removeAttribute(COUNT_ATTR);
        }
      }
    };
    for (const child of Array.from(root.children)) {
      if (!(child instanceof HTMLElement) || child.hasAttribute('data-okt')) continue;
      const isHeading = child.hasAttribute(HEADING_ATTR);
      if (isHeading) closeUpTo(Number(child.dataset.oktFoldLevel));
      const hidden = stack.some((s) => s.folded);
      if (child.hasAttribute(HIDDEN_ATTR) !== hidden) child.toggleAttribute(HIDDEN_ATTR, hidden);
      // Every block of a section counts, nested sections included.
      for (const s of stack) s.count++;
      if (isHeading) {
        stack.push({
          level: Number(child.dataset.oktFoldLevel),
          folded: child.getAttribute(HEADING_ATTR) === 'closed',
          count: 0,
          el: child,
        });
      }
    }
    closeUpTo(0);
    fitLimitedBox(root);
  };

  /**
   * KanbanFlow cuts long descriptions at 250 px with a fade and a "show all"
   * button. Once folded sections make it fit, drop that cut.
   */
  const fitLimitedBox = (root: HTMLElement): void => {
    const wrapper = root.matches(DESCRIPTION_SELECTOR)
      ? root.closest<HTMLElement>('.taskDetails-descriptionWrapper')
      : null;
    if (!wrapper) return;
    const folded = Boolean(root.querySelector(`:scope > [${HEADING_ATTR}='closed']`));
    const fits = folded && root.scrollHeight <= root.clientHeight + 1;
    if (wrapper.hasAttribute(FITS_ATTR) !== fits) wrapper.toggleAttribute(FITS_ATTR, fits);
  };

  const decorate = (roots: HTMLElement[]): void => {
    for (const root of roots) {
      const headings = headingsOf(root);
      if (!headings.length) {
        if (root.hasAttribute(ROOT_ATTR)) undecorate(root);
        continue;
      }
      const taskKey = taskKeyOf(root);
      const state = taskKey ? load(taskKey) : {};
      const saved = state[containerKeyOf(root)] ?? {};
      root.setAttribute(ROOT_ATTR, '');
      for (const { el, level, key } of headings) {
        if (!el.querySelector(':scope > .okt-fold__toggle')) el.prepend(createToggle());
        const folded = saved[key] ?? options.startCollapsed;
        const value = folded ? 'closed' : 'open';
        if (el.getAttribute(HEADING_ATTR) !== value) el.setAttribute(HEADING_ATTR, value);
        if (el.dataset.oktFoldLevel !== String(level)) el.dataset.oktFoldLevel = String(level);
        if (el.dataset.oktFoldKey !== key) el.dataset.oktFoldKey = key;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-expanded', String(!folded));
        if (el.tabIndex !== 0) el.tabIndex = 0;
        el.title = folded ? 'Desplegar (Alt+clic: todas)' : 'Plegar (Alt+clic: todas)';
      }
      // Headings that are no longer headings (edited description).
      root
        .querySelectorAll<HTMLElement>(`:scope > [${HEADING_ATTR}]`)
        .forEach((el) => {
          if (!headings.some((h) => h.el === el)) undecorateHeading(el);
        });
      layout(root);
    }
  };

  const toggle = (heading: HTMLElement, all: boolean): void => {
    const root = heading.parentElement;
    if (!root?.hasAttribute(ROOT_ATTR)) return;
    const fold = heading.getAttribute(HEADING_ATTR) !== 'closed';
    const taskKey = taskKeyOf(root);
    const state = taskKey ? { ...load(taskKey) } : {};
    const containerKey = containerKeyOf(root);
    const saved = { ...(state[containerKey] ?? {}) };
    const targets = all ? headingsOf(root) : headingsOf(root).filter((h) => h.el === heading);
    for (const { key } of targets) {
      // Only remember what differs from the default.
      if (fold === options.startCollapsed) delete saved[key];
      else saved[key] = fold;
    }
    state[containerKey] = saved;
    if (taskKey) save(taskKey, state);
    decorate([root]);
  };

  const headingFromEvent = (e: Event): HTMLElement | null => {
    const target = e.target as Element | null;
    // Links inside a heading keep working.
    if (target?.closest('a')) return null;
    return target?.closest<HTMLElement>(`[${ROOT_ATTR}] > [${HEADING_ATTR}]`) ?? null;
  };

  // KanbanFlow opens the editor when the description is clicked: keep it closed.
  const swallow = (e: Event) => {
    if (headingFromEvent(e)) e.stopPropagation();
  };
  const onClick = (e: MouseEvent) => {
    const heading = headingFromEvent(e);
    if (!heading) return;
    // Let the user select the heading text.
    if (window.getSelection()?.toString()) return;
    e.preventDefault();
    e.stopPropagation();
    toggle(heading, e.altKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const heading = headingFromEvent(e);
    if (!heading || e.target !== heading) return;
    e.preventDefault();
    e.stopPropagation();
    toggle(heading, e.altKey);
  };

  const swallowTypes = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick'];
  for (const type of swallowTypes) document.addEventListener(type, swallow, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  if (options.remember) pruneStorage();
  const unwatch = watchElements(selector, decorate);

  function undecorateHeading(el: HTMLElement): void {
    el.querySelector(':scope > .okt-fold__toggle')?.remove();
    for (const attr of [HEADING_ATTR, COUNT_ATTR, 'role', 'aria-expanded', 'tabindex', 'title']) {
      el.removeAttribute(attr);
    }
    delete el.dataset.oktFoldLevel;
    delete el.dataset.oktFoldKey;
  }

  function undecorate(root: HTMLElement): void {
    root.removeAttribute(ROOT_ATTR);
    root.querySelectorAll<HTMLElement>(`:scope > [${HEADING_ATTR}]`).forEach(undecorateHeading);
    root
      .querySelectorAll(`:scope > [${HIDDEN_ATTR}]`)
      .forEach((el) => el.removeAttribute(HIDDEN_ATTR));
    root.closest(`[${FITS_ATTR}]`)?.removeAttribute(FITS_ATTR);
  }

  return () => {
    for (const type of swallowTypes) document.removeEventListener(type, swallow, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    unwatch();
    removeStyle();
    document.querySelectorAll<HTMLElement>(`[${ROOT_ATTR}]`).forEach(undecorate);
  };
}
