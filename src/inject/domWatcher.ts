/**
 * Shared, incremental DOM watcher for board tools.
 *
 * One MutationObserver for the whole page; each subscriber asks for a CSS
 * selector and is called (batched, once per animation frame) with the
 * matching elements that were added or whose content changed:
 * - added nodes that match the selector or contain matches;
 * - the closest match of any node whose children / text changed.
 *
 * Mutations made by OpoKanbanTools itself (elements with `data-okt`) are
 * ignored, so decorators can write to the cards they watch without looping.
 * Decorators must still be idempotent (no DOM writes when nothing changed).
 */

type Subscriber = {
  selector: string;
  callback: (elements: HTMLElement[]) => void;
  pending: Set<HTMLElement>;
  full: boolean;
};

const subscribers = new Set<Subscriber>();
let observer: MutationObserver | null = null;
let rafId: number | null = null;

function isOwn(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement;
  return Boolean(el?.closest('[data-okt]'));
}

function collect(sub: Subscriber, node: Node): void {
  if (node instanceof HTMLElement) {
    if (node.matches(sub.selector)) sub.pending.add(node);
    node
      .querySelectorAll<HTMLElement>(sub.selector)
      .forEach((el) => sub.pending.add(el));
  }
}

function closestMatch(sub: Subscriber, node: Node): void {
  const el = node instanceof Element ? node : node.parentElement;
  const match = el?.closest<HTMLElement>(sub.selector);
  if (match) sub.pending.add(match);
}

function flush(): void {
  rafId = null;
  for (const sub of subscribers) {
    let elements: HTMLElement[];
    if (sub.full) {
      sub.full = false;
      sub.pending.clear();
      elements = Array.from(
        document.querySelectorAll<HTMLElement>(sub.selector),
      );
    } else {
      if (!sub.pending.size) continue;
      elements = Array.from(sub.pending).filter((el) => el.isConnected);
      sub.pending.clear();
    }
    if (!elements.length) continue;
    try {
      sub.callback(elements);
    } catch (err) {
      console.warn('[OpoKanbanTools] DOM watcher callback failed', err);
    }
  }
}

function schedule(): void {
  if (rafId === null) rafId = requestAnimationFrame(flush);
}

function onMutations(mutations: MutationRecord[]): void {
  let touched = false;
  for (const m of mutations) {
    if (m.type === 'characterData') {
      if (isOwn(m.target)) continue;
      for (const sub of subscribers) closestMatch(sub, m.target);
      touched = true;
      continue;
    }
    const added = Array.from(m.addedNodes).filter((n) => !isOwn(n));
    const removedOwnOnly =
      m.removedNodes.length > 0 &&
      Array.from(m.removedNodes).every(
        (n) => n instanceof Element && n.hasAttribute('data-okt'),
      );
    if (!added.length && (removedOwnOnly || !m.removedNodes.length)) continue;
    if (isOwn(m.target)) continue;
    for (const sub of subscribers) {
      closestMatch(sub, m.target);
      for (const node of added) collect(sub, node);
    }
    touched = true;
  }
  if (touched) schedule();
}

/**
 * Calls `callback` with every element matching `selector` now (next frame)
 * and later with the matches that were added / changed. Returns unsubscribe.
 */
export function watchElements(
  selector: string,
  callback: (elements: HTMLElement[]) => void,
): () => void {
  const sub: Subscriber = { selector, callback, pending: new Set(), full: true };
  subscribers.add(sub);
  if (!observer) {
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  schedule();

  return () => {
    subscribers.delete(sub);
    if (!subscribers.size) {
      observer?.disconnect();
      observer = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

/** Re-runs `callback` for every current match on the next frame. */
export function rescan(callback: (elements: HTMLElement[]) => void): void {
  for (const sub of subscribers) {
    if (sub.callback === callback) sub.full = true;
  }
  schedule();
}

/** Injects a `<style data-okt="…">`; returns a function that removes it. */
export function mountStyle(id: string, css: string): () => void {
  const style = document.createElement('style');
  style.setAttribute('data-okt', id);
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
  return () => style.remove();
}

/**
 * Shared row at the bottom of a card where tools put small badges
 * (stale age, PR status…). Created on demand; `order` sorts the badges.
 */
export function cardBadgeRow(card: HTMLElement): HTMLElement {
  let row = card.querySelector<HTMLElement>(':scope > .okt-card-badges');
  if (!row) {
    row = document.createElement('div');
    row.className = 'okt-card-badges';
    row.setAttribute('data-okt', 'card-badges');
    const timerBtn = card.querySelector(':scope > .okt-board-timer');
    card.insertBefore(row, timerBtn);
  }
  return row;
}

/** Removes `badge` and its row when the row ends up empty. */
export function removeCardBadge(badge: Element | null | undefined): void {
  if (!badge) return;
  const row = badge.parentElement;
  badge.remove();
  if (row?.classList.contains('okt-card-badges') && !row.children.length) {
    row.remove();
  }
}

/** Stops KanbanFlow from opening the task / starting a drag on `el`. */
export function swallowCardEvents(el: HTMLElement): void {
  const swallow = (e: Event) => e.stopPropagation();
  for (const type of [
    'mousedown',
    'mouseup',
    'pointerdown',
    'pointerup',
    'touchstart',
    'dblclick',
    'contextmenu',
    'click',
  ]) {
    el.addEventListener(type, swallow);
  }
}
