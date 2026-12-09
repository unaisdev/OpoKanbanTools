/**
 * Nested lists for the visual editor.
 *
 * Chrome's `indent` / `outdent` commands nest a list directly inside another
 * list (`<ul><li>a</li><ul><li>b</li></ul></ul>`), which Markdown cannot
 * express: the sub-item came out as a flat `- b`. Here a sub-list always lives
 * inside its parent item, and it is a bullet list (KanbanFlow shows sub-items
 * as hollow circles `◦`), whatever the parent list type is.
 */

const LIST = /^(UL|OL)$/;

type Caret = { anchor: Node; anchorOffset: number; focus: Node; focusOffset: number };

/** Moving nodes collapses ranges inside them: save and restore the caret. */
function saveCaret(): Caret | null {
  const sel = document.getSelection();
  if (!sel?.anchorNode || !sel.focusNode) return null;
  return {
    anchor: sel.anchorNode,
    anchorOffset: sel.anchorOffset,
    focus: sel.focusNode,
    focusOffset: sel.focusOffset,
  };
}

function restoreCaret(caret: Caret | null): void {
  if (!caret?.anchor.isConnected || !caret.focus.isConnected) return;
  document
    .getSelection()
    ?.setBaseAndExtent(caret.anchor, caret.anchorOffset, caret.focus, caret.focusOffset);
}

/** The last direct sub-list of an item (where new sub-items go). */
function trailingSubList(li: HTMLElement): HTMLElement | null {
  const last = li.lastElementChild as HTMLElement | null;
  return last && LIST.test(last.nodeName) ? last : null;
}

/**
 * Tab: makes the item a sub-item of the previous one (bullet sub-list).
 * Returns false when there is no previous item (first item stays put).
 */
export function indentListItem(li: HTMLElement): boolean {
  const prev = li.previousElementSibling as HTMLElement | null;
  if (!prev || prev.nodeName !== 'LI') return false;
  const caret = saveCaret();
  let sub = trailingSubList(prev);
  if (!sub) {
    sub = document.createElement('ul');
    prev.appendChild(sub);
  }
  sub.appendChild(li);
  // The item's own sub-items move up next to it (one level, not two).
  const own = trailingSubList(li);
  if (own && own !== sub) {
    while (own.firstChild) sub.appendChild(own.firstChild);
    own.remove();
  }
  restoreCaret(caret);
  return true;
}

/**
 * Shift+Tab: moves a sub-item one level up, after its parent item; the items
 * below it become its own sub-items. Returns false for top-level items (the
 * caller then lets the browser leave the list).
 */
export function outdentListItem(li: HTMLElement): boolean {
  const list = li.parentElement;
  const parentLi = list?.parentElement;
  if (!list || !parentLi || parentLi.nodeName !== 'LI') return false;
  const caret = saveCaret();
  const following: Element[] = [];
  for (let next = li.nextElementSibling; next; next = next.nextElementSibling) {
    following.push(next);
  }
  if (following.length) {
    let sub = trailingSubList(li);
    if (!sub) {
      sub = document.createElement(list.nodeName.toLowerCase());
      li.appendChild(sub);
    }
    for (const item of following) sub.appendChild(item);
  }
  parentLi.after(li);
  if (!list.children.length) list.remove();
  restoreCaret(caret);
  return true;
}

/**
 * Moves lists nested directly in a list (Chrome's indent, pasted HTML) into
 * the previous item, so they convert to indented Markdown.
 */
export function normalizeLists(root: HTMLElement): void {
  for (const inner of Array.from(root.querySelectorAll(':is(ul, ol) > :is(ul, ol)'))) {
    const prev = inner.previousElementSibling;
    if (prev?.nodeName === 'LI') {
      prev.appendChild(inner);
    } else {
      // No item before it: wrap it in one of its own.
      const li = document.createElement('li');
      inner.before(li);
      li.appendChild(inner);
    }
  }
}

/**
 * Chrome's `insertUnorderedList` / `insertOrderedList` leave the new list
 * inside the paragraph it came from (`<p><ul>…</ul></p>`), which is invalid
 * HTML and breaks the task checkboxes and the caret. Moves those lists out,
 * splitting the paragraph around them.
 */
export function unwrapListsFromParagraphs(root: HTMLElement): void {
  const lists = Array.from(root.querySelectorAll<HTMLElement>('p > :is(ul, ol)'));
  if (!lists.length) return;
  const caret = saveCaret();
  for (const list of lists) {
    const p = list.parentElement;
    if (!p || p.nodeName !== 'P') continue;
    const after = document.createElement('p');
    while (list.nextSibling) after.appendChild(list.nextSibling);
    p.after(list);
    list.after(after);
    for (const block of [p, after]) {
      const empty = !block.textContent?.trim() && !block.querySelector('img, input, ul, ol, table');
      if (empty) block.remove();
    }
  }
  restoreCaret(caret);
}
