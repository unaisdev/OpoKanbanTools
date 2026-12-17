import { EMOJI_CATEGORIES, emojiWords, searchEmojis, type Emoji } from './data';

/**
 * Emoji picker popover and the button that opens it, shared by every editor
 * (KanbanFlow's Write / Visual editors, the private note…).
 *
 * The emoji goes in at the caret of the editor the button belongs to, with
 * `execCommand('insertText')` so it is one undoable step and the editors'
 * own `input` handlers (Vue, the visual editor) see it.
 */

/** A textarea / input, or a contenteditable element. */
export type EmojiTarget = HTMLTextAreaElement | HTMLInputElement | HTMLElement;

export type EmojiPickerOptions = {
  /** Close after inserting one (Shift+click keeps it open either way). */
  closeOnPick: boolean;
};

const RECENT_KEY = 'okt-emoji-recent';
const RECENT_MAX = 24;
const COLUMNS = 8;
/** Set on <html> while the tool is on; buttons are hidden without it. */
export const ENABLED_ATTR = 'data-okt-emoji';

let options: EmojiPickerOptions = { closeOnPick: true };

export function setEmojiPickerOptions(next: EmojiPickerOptions): void {
  options = next;
}

const SMILEY_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 14.5s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01"/><path d="M15 9.5h.01"/></svg>`;

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function pushRecent(char: string): void {
  const list = [char, ...readRecent().filter((c) => c !== char)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Not remembered.
  }
}

function isTextControl(el: EmojiTarget): el is HTMLTextAreaElement | HTMLInputElement {
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
}

/** Where the caret was when the picker opened. */
type Caret =
  | { kind: 'text'; start: number; end: number }
  | { kind: 'rich'; range: Range | null };

function readCaret(target: EmojiTarget): Caret {
  if (isTextControl(target)) {
    return {
      kind: 'text',
      start: target.selectionStart ?? target.value.length,
      end: target.selectionEnd ?? target.value.length,
    };
  }
  const sel = document.getSelection();
  const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
  return {
    kind: 'rich',
    range: range && target.contains(range.commonAncestorContainer) ? range.cloneRange() : null,
  };
}

/** Inserts `text` at `caret` in `target`; returns the caret after it. */
function insertAt(target: EmojiTarget, caret: Caret, text: string): Caret {
  target.focus({ preventScroll: true });
  if (caret.kind === 'text' && isTextControl(target)) {
    target.setSelectionRange(caret.start, caret.end);
    if (!document.execCommand('insertText', false, text)) {
      target.setRangeText(text, caret.start, caret.end, 'end');
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const at = target.selectionEnd ?? caret.start + text.length;
    return { kind: 'text', start: at, end: at };
  }
  const sel = document.getSelection();
  if (sel) {
    let range = caret.kind === 'rich' ? caret.range : null;
    if (!range || !target.contains(range.commonAncestorContainer)) {
      // No caret inside yet: at the end.
      range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }
  document.execCommand('insertText', false, text);
  const after = document.getSelection();
  return { kind: 'rich', range: after?.rangeCount ? after.getRangeAt(0).cloneRange() : null };
}

class EmojiPopover {
  readonly el: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private readonly footer: HTMLElement;
  private anchor: HTMLElement | null = null;
  private target: EmojiTarget | null = null;
  private caret: Caret | null = null;
  private readonly onDocDown = (e: Event) => {
    const t = e.target as Node;
    if (!this.el.contains(t) && !this.anchor?.contains(t)) this.close(false);
  };
  private readonly onViewport = () => this.position();

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'okt-emoji';
    this.el.setAttribute('data-okt', 'emoji-picker');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Insertar emoji');
    this.el.hidden = true;

    this.search = document.createElement('input');
    this.search.type = 'search';
    this.search.className = 'okt-emoji__search';
    this.search.placeholder = 'Buscar emoji (hecho, bug, fiesta…)';
    this.search.setAttribute('aria-label', 'Buscar emoji');
    this.search.addEventListener('input', () => this.render());

    this.tabs = document.createElement('div');
    this.tabs.className = 'okt-emoji__tabs';
    this.tabs.setAttribute('role', 'tablist');

    this.body = document.createElement('div');
    this.body.className = 'okt-emoji__body';

    this.footer = document.createElement('div');
    this.footer.className = 'okt-emoji__footer';

    this.el.append(this.search, this.tabs, this.body, this.footer);

    // The page (KanbanFlow's dialog, its shortcuts, the editor the picker is
    // mounted in) must not react to what happens inside the picker.
    for (const type of [
      'mousedown',
      'mouseup',
      'click',
      'pointerdown',
      'pointerup',
      'keyup',
      'keypress',
      'beforeinput',
      'input',
      'paste',
      'focusin',
      'focusout',
    ]) {
      this.el.addEventListener(type, (e) => e.stopPropagation());
    }
    this.el.addEventListener('keydown', (e) => this.onKey(e));
    this.el.addEventListener('mouseover', (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('.okt-emoji__item');
      if (btn) this.showWords(btn.dataset.char ?? '');
    });
    this.el.addEventListener('focusin', (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('.okt-emoji__item');
      if (btn) this.showWords(btn.dataset.char ?? '');
    });
    this.body.addEventListener('click', (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('.okt-emoji__item');
      if (btn?.dataset.char) this.pick(btn.dataset.char, e.shiftKey);
    });
    this.tabs.addEventListener('click', (e) => {
      const tab = (e.target as Element).closest<HTMLButtonElement>('.okt-emoji__tab');
      if (!tab) return;
      if (this.search.value) {
        this.search.value = '';
        this.render();
      }
      this.body
        .querySelector<HTMLElement>(`[data-cat="${tab.dataset.cat}"]`)
        ?.scrollIntoView({ block: 'start' });
    });
    this.body.addEventListener('scroll', () => this.markTab(), { passive: true });
  }

  isOpenFor(anchor: HTMLElement): boolean {
    return !this.el.hidden && this.anchor === anchor;
  }

  /**
   * `host`: where the picker is mounted. KanbanFlow's editors save and close
   * on any click outside their element (a capture listener on the document),
   * so for them the picker must live inside the editor.
   */
  open(anchor: HTMLElement, target: EmojiTarget, host: HTMLElement = document.body): void {
    if (this.el.parentElement !== host) host.appendChild(this.el);
    this.anchor = anchor;
    this.target = target;
    this.caret = readCaret(target);
    this.search.value = '';
    this.renderTabs();
    this.render();
    this.el.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    this.position();
    this.body.scrollTop = 0;
    this.markTab();
    this.search.focus({ preventScroll: true });
    document.addEventListener('mousedown', this.onDocDown, true);
    window.addEventListener('resize', this.onViewport);
    window.addEventListener('scroll', this.onViewport, true);
  }

  /** `refocus`: give the focus back to the editor (Esc, pick). */
  close(refocus: boolean): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.anchor?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', this.onDocDown, true);
    window.removeEventListener('resize', this.onViewport);
    window.removeEventListener('scroll', this.onViewport, true);
    const target = this.target;
    const caret = this.caret;
    this.anchor = null;
    this.target = null;
    this.caret = null;
    if (refocus && target?.isConnected) {
      target.focus({ preventScroll: true });
      if (caret?.kind === 'text' && isTextControl(target)) target.setSelectionRange(caret.start, caret.end);
      else if (caret?.kind === 'rich' && caret.range) {
        const sel = document.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(caret.range);
      }
    }
  }

  destroy(): void {
    this.close(false);
    this.el.remove();
  }

  private pick(char: string, keepOpen: boolean): void {
    const target = this.target;
    if (!target?.isConnected || !this.caret) {
      this.close(false);
      return;
    }
    this.caret = insertAt(target, this.caret, char);
    pushRecent(char);
    if (options.closeOnPick && !keepOpen) {
      this.close(true);
    } else {
      // Keep picking: back to the picker, recents updated.
      this.renderTabs();
      if (!this.search.value) this.render();
      this.body.querySelector<HTMLButtonElement>(`.okt-emoji__item[data-char="${CSS.escape(char)}"]`)?.focus({ preventScroll: true });
    }
  }

  private position(): void {
    if (!this.anchor || this.el.hidden) return;
    if (!this.anchor.isConnected) {
      this.close(false);
      return;
    }
    const a = this.anchor.getBoundingClientRect();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left = a.right - w;
    left = Math.max(8, Math.min(left, vw - w - 8));
    let top = a.bottom + 6;
    if (top + h > vh - 8 && a.top - h - 6 >= 8) top = a.top - h - 6;
    top = Math.max(8, Math.min(top, vh - h - 8));
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
    // Inside a transformed ancestor (a dialog), `fixed` is relative to it:
    // shift by what is off.
    const got = this.el.getBoundingClientRect();
    const dx = got.left - left;
    const dy = got.top - top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      this.el.style.left = `${Math.round(left - dx)}px`;
      this.el.style.top = `${Math.round(top - dy)}px`;
    }
  }

  private sections(): Array<{ id: string; name: string; emojis: Emoji[] }> {
    const recent = readRecent().map((char) => ({ char, words: emojiWords(char) }));
    return [
      ...(recent.length ? [{ id: 'recent', name: 'Recientes', emojis: recent }] : []),
      ...EMOJI_CATEGORIES,
    ];
  }

  private renderTabs(): void {
    const recent = readRecent().length > 0;
    const tabs = [
      ...(recent ? [{ id: 'recent', name: 'Recientes', icon: '🕘' }] : []),
      ...EMOJI_CATEGORIES.map(({ id, name, icon }) => ({ id, name, icon })),
    ];
    this.tabs.replaceChildren(
      ...tabs.map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'okt-emoji__tab';
        b.dataset.cat = t.id;
        b.title = t.name;
        b.setAttribute('aria-label', t.name);
        b.setAttribute('role', 'tab');
        b.textContent = t.icon;
        b.tabIndex = -1;
        return b;
      }),
    );
  }

  private item(e: Emoji): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'okt-emoji__item';
    b.dataset.char = e.char;
    b.textContent = e.char;
    b.title = e.words;
    b.setAttribute('aria-label', e.words.split(' ').slice(0, 2).join(' ') || e.char);
    b.tabIndex = -1;
    return b;
  }

  private grid(emojis: Emoji[]): HTMLElement {
    const g = document.createElement('div');
    g.className = 'okt-emoji__grid';
    g.append(...emojis.map((e) => this.item(e)));
    return g;
  }

  private render(): void {
    const query = this.search.value.trim();
    this.el.classList.toggle('okt-emoji--searching', Boolean(query));
    if (query) {
      const found = searchEmojis(query);
      if (!found.length) {
        const empty = document.createElement('p');
        empty.className = 'okt-emoji__empty';
        empty.textContent = 'Ningún emoji con esas palabras.';
        this.body.replaceChildren(empty);
      } else {
        this.body.replaceChildren(this.grid(found));
      }
      this.body.scrollTop = 0;
    } else {
      this.body.replaceChildren(
        ...this.sections().map((s) => {
          const sec = document.createElement('section');
          sec.dataset.cat = s.id;
          const h = document.createElement('h4');
          h.className = 'okt-emoji__title';
          h.textContent = s.name;
          sec.append(h, this.grid(s.emojis));
          return sec;
        }),
      );
    }
    this.firstItem()?.setAttribute('tabindex', '0');
    this.showWords('');
  }

  private markTab(): void {
    if (this.search.value) return;
    const top = this.body.getBoundingClientRect().top + 4;
    let current = '';
    for (const sec of this.body.querySelectorAll<HTMLElement>('section')) {
      if (sec.getBoundingClientRect().top <= top) current = sec.dataset.cat ?? '';
    }
    current ||= this.body.querySelector<HTMLElement>('section')?.dataset.cat ?? '';
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.okt-emoji__tab')) {
      const on = tab.dataset.cat === current;
      tab.classList.toggle('okt-emoji__tab--on', on);
      tab.setAttribute('aria-selected', String(on));
    }
  }

  private showWords(char: string): void {
    const words = char ? emojiWords(char) : '';
    this.footer.textContent = '';
    if (char) {
      const big = document.createElement('span');
      big.className = 'okt-emoji__preview';
      big.textContent = char;
      const label = document.createElement('span');
      label.textContent = words.split(' ').slice(0, 4).join(' · ');
      this.footer.append(big, label);
    } else {
      this.footer.textContent = options.closeOnPick
        ? 'Mayús + clic para insertar varios'
        : 'Esc para cerrar';
    }
  }

  private items(): HTMLButtonElement[] {
    return Array.from(this.body.querySelectorAll<HTMLButtonElement>('.okt-emoji__item'));
  }

  private firstItem(): HTMLButtonElement | null {
    return this.body.querySelector<HTMLButtonElement>('.okt-emoji__item');
  }

  private onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close(true);
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const inSearch = active === this.search;
    if (inSearch) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = this.firstItem();
        if (first?.dataset.char) this.pick(first.dataset.char, e.shiftKey);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.firstItem()?.focus();
      }
      return;
    }
    const items = this.items();
    const i = active ? items.indexOf(active as HTMLButtonElement) : -1;
    if (i < 0) return;
    // Rows follow the visual grid of each section.
    const grid = active!.parentElement;
    const inGrid = Array.from(grid?.children ?? []) as HTMLButtonElement[];
    const j = inGrid.indexOf(active as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (e.key === 'ArrowRight') next = items[i + 1];
    else if (e.key === 'ArrowLeft') next = items[i - 1];
    else if (e.key === 'ArrowDown') {
      next = inGrid[j + COLUMNS];
      if (!next) {
        const col = j % COLUMNS;
        if (j - col + COLUMNS < inGrid.length) {
          // A shorter last row below: its last emoji.
          next = inGrid[inGrid.length - 1];
        } else {
          // Last row: same column in the next section.
          const nextGrid = grid?.parentElement?.nextElementSibling?.querySelector<HTMLElement>('.okt-emoji__grid');
          const kids = Array.from(nextGrid?.children ?? []) as HTMLButtonElement[];
          next = kids[Math.min(col, kids.length - 1)];
        }
      }
    } else if (e.key === 'ArrowUp') {
      next = inGrid[j - COLUMNS];
      if (!next) {
        const prevGrid = grid?.parentElement?.previousElementSibling?.querySelector<HTMLElement>('.okt-emoji__grid');
        if (prevGrid) {
          const kids = Array.from(prevGrid.children) as HTMLButtonElement[];
          const lastRow = kids.length - 1 - ((kids.length - 1) % COLUMNS);
          next = kids[Math.min(lastRow + (j % COLUMNS), kids.length - 1)];
        } else {
          this.search.focus();
          e.preventDefault();
          return;
        }
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const char = (active as HTMLElement).dataset.char;
      if (char) this.pick(char, e.shiftKey);
      return;
    } else {
      // Typing a letter searches.
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) this.search.focus();
      return;
    }
    if (next) {
      e.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest' });
    }
  }
}

let popover: EmojiPopover | null = null;

function getPopover(): EmojiPopover {
  popover ??= new EmojiPopover();
  return popover;
}

/** Closes and removes the picker (tool unmounted). */
export function destroyEmojiPicker(): void {
  popover?.destroy();
  popover = null;
}

/**
 * A smiley button that opens the picker for the editor `getTarget` returns
 * at click time (null: the button does nothing). `className` adds the
 * host's own classes so it sits like the editor's other buttons; `getHost`
 * says where to mount the picker (default: `<body>`).
 */
export function createEmojiButton(
  getTarget: () => EmojiTarget | null,
  className = '',
  getHost?: () => HTMLElement | null,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `okt-emoji-btn ${className}`.trim();
  btn.setAttribute('data-okt', 'emoji-button');
  btn.title = 'Insertar emoji';
  btn.setAttribute('aria-label', 'Insertar emoji');
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = SMILEY_ICON;
  // Keep the caret / selection in the editor while clicking.
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const picker = getPopover();
    if (picker.isOpenFor(btn)) {
      picker.close(true);
      return;
    }
    const target = getTarget();
    if (target) picker.open(btn, target, getHost?.() ?? document.body);
  });
  return btn;
}
