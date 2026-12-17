import { getCardColumnIndex, getColumnNames } from '@/src/inject/boardData';
import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import {
  TASK_CLOSE_SELECTOR,
  ensureTaskHeaderButton,
  removeTaskHeaderButtons,
} from '@/src/inject/taskHeader';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import css from './bookmarks.css?inline';
import { readBookmarks, updateBookmark, watchBookmarks, type Bookmark, type Bookmarks } from './store';
import { createEmojiButton } from '@/src/tools/emoji-picker/picker';

/**
 * Marcadores y notas: a star on each card to mark the tasks you want to come
 * back to, and a private note per task, both only in this browser. A header
 * button lists them and can dim every other card.
 */

export type BookmarkOptions = {
  /** Star on every card on hover (marked cards always show it). */
  hoverStar: boolean;
  /** How a card shows that it has a note. */
  noteOnCard: 'none' | 'icon' | 'line';
};

const STAR_CLASS = 'okt-bm-star';
const NOTE_ICON_CLASS = 'okt-bm-noteicon';
const NOTE_LINE_CLASS = 'okt-bm-noteline';
const NOTE_BOX_CLASS = 'okt-bm-note';
const CARD_ATTR = 'data-okt-bm';
const FILTER_ATTR = 'data-okt-bm-filter';
const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const BUTTON_CLASS = 'okt-bm-toggle';
const PANEL_CLASS = 'okt-bm-panel';
const HEAD_BUTTON_ID = 'bookmark';
const FILTER_KEY = 'okt-bookmarks-filter';
const TASK_URL = 'https://kanbanflow.com/t/';
const SAVE_DELAY = 500;

const svg = (body: string, size: number, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const STAR_PATH =
  '<path d="M11.5 2.8a.6.6 0 0 1 1 0l2.6 5.3 5.8.8a.6.6 0 0 1 .3 1l-4.2 4.1 1 5.8a.6.6 0 0 1-.9.6L12 17.7l-5.2 2.7a.6.6 0 0 1-.8-.6l1-5.8-4.3-4.1a.6.6 0 0 1 .3-1l5.9-.8z"/>';
const NOTE_PATH = '<path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6"/>';

function preview(note: string, max = 300): string {
  const text = note.trim().replace(/\n{3,}/g, '\n\n');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function readFilter(): boolean {
  try {
    return localStorage.getItem(FILTER_KEY) === '1';
  } catch {
    return false;
  }
}

function writeFilter(on: boolean): void {
  try {
    localStorage.setItem(FILTER_KEY, on ? '1' : '0');
  } catch {
    // Not remembered.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountBookmarks(options: BookmarkOptions): () => void {
  const removeStyle = mountStyle('bookmarks-style', css);
  const root = document.documentElement;
  const board = location.pathname.startsWith('/board/') ? location.pathname : undefined;

  let marks: Bookmarks = {};
  let loaded = false;
  let filter = readFilter();
  let panel: HTMLElement | null = null;
  /** Task whose note should get the focus once its dialog shows it. */
  let focusNoteOf: string | null = null;
  /** Note edits not saved yet, by task. */
  const pending = new Map<string, { timer: number; note: string; name: string }>();
  const dialogIds = new WeakMap<HTMLElement, { title: string; id: string | null }>();

  const cardOf = (id: string) => document.querySelector<HTMLElement>(`.task[data-taskid="${id}"]`);
  const cardName = (card: Element | null) =>
    (card?.querySelector('.task-name')?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const save = (id: string, patch: Partial<Bookmark>, name?: string): void => {
    const known = name || cardName(cardOf(id)) || marks[id]?.name;
    // Only a task on this board (or open here) moves its entry to this board.
    const here =
      board && (cardOf(id) || document.querySelector(`.${NOTE_BOX_CLASS}[data-task="${id}"]`)) ? board : undefined;
    // Optimistic: the board answers at once; storage confirms right after.
    const next: Bookmark = { ...marks[id], ...patch, updatedAt: Date.now() };
    if (known) next.name = known;
    if (here) next.board = here;
    if (!next.star && !next.note?.trim()) {
      const { [id]: _gone, ...rest } = marks;
      marks = rest;
    } else marks = { ...marks, [id]: next };
    renderAll();
    void updateBookmark(id, { ...patch, ...(known ? { name: known } : {}), ...(here ? { board: here } : {}) }).catch(
      (err) => console.warn('[OpoKanbanTools] Bookmark not saved', err),
    );
  };

  const toggleStar = (id: string, name?: string) => save(id, { star: !marks[id]?.star }, name);

  const openTask = (id: string): boolean => {
    const name = cardOf(id)?.querySelector<HTMLElement>('.task-name');
    if (!name) return false;
    name.click();
    return true;
  };

  // ── Cards ───────────────────────────────────────────────────────────────

  const decorateCard = (card: HTMLElement): void => {
    const id = card.dataset.taskid;
    if (!id) return;
    const mark = marks[id];
    const starred = Boolean(mark?.star);
    if (card.hasAttribute(CARD_ATTR) !== starred) card.toggleAttribute(CARD_ATTR, starred);

    const row = card.querySelector<HTMLElement>(':scope > .task-iconRow');
    let star = card.querySelector<HTMLButtonElement>(`.${STAR_CLASS}`);
    if (!loaded || (!options.hoverStar && !starred) || !row) {
      star?.remove();
      star = null;
    } else {
      if (!star) {
        star = el('button', STAR_CLASS);
        star.type = 'button';
        star.setAttribute('data-okt', 'bookmark-star');
        star.innerHTML = svg(STAR_PATH, 15);
        swallowCardEvents(star);
        star.addEventListener('click', (e) => {
          e.preventDefault();
          toggleStar(id, cardName(card));
        });
        const icons = row.querySelector(':scope > .task-icons');
        if (icons) icons.after(star);
        else row.prepend(star);
      }
      if (star.getAttribute('aria-pressed') !== String(starred)) {
        star.setAttribute('aria-pressed', String(starred));
        star.title = starred ? 'Quitar la marca (solo tú la ves)' : 'Marcar la tarea (solo tú la ves)';
        star.setAttribute('aria-label', star.title);
      }
    }

    const note = mark?.note?.trim() ? mark.note : '';
    let icon = card.querySelector<HTMLButtonElement>(`.${NOTE_ICON_CLASS}`);
    if (!note || options.noteOnCard !== 'icon' || !row) {
      icon?.remove();
    } else {
      if (!icon) {
        icon = el('button', NOTE_ICON_CLASS);
        icon.type = 'button';
        icon.setAttribute('data-okt', 'bookmark-note-icon');
        icon.innerHTML = svg(NOTE_PATH, 14);
        swallowCardEvents(icon);
        icon.addEventListener('click', (e) => {
          e.preventDefault();
          focusNoteOf = id;
          openTask(id);
        });
        const before = star ?? row.querySelector(':scope > .task-icons');
        if (before) before.after(icon);
        else row.prepend(icon);
      }
      const title = `Nota privada:\n${preview(note)}`;
      if (icon.title !== title) icon.title = title;
    }

    let line = card.querySelector<HTMLElement>(`.${NOTE_LINE_CLASS}`);
    if (!note || options.noteOnCard !== 'line') {
      if (line) removeCardBadge(line);
    } else {
      if (!line) {
        line = el('span', NOTE_LINE_CLASS);
        line.setAttribute('data-okt', 'bookmark-note-line');
        cardBadgeRow(card).prepend(line);
      }
      const text = preview(note, 160).replace(/\s+/g, ' ');
      if (line.textContent !== text) {
        line.textContent = text;
        line.title = `Nota privada:\n${preview(note)}`;
      }
    }
  };

  const decorateCards = (cards: HTMLElement[]) => cards.forEach(decorateCard);

  // ── Open task: header star and private note ─────────────────────────────

  const taskIdOf = (main: HTMLElement): string | null => {
    const title = (main.querySelector('.taskDetails-name')?.textContent ?? '').trim();
    const cached = dialogIds.get(main);
    if (cached && cached.title === title) return cached.id;
    const id = scrapeTaskContext(main.closest('.taskDetails-wrapper') ?? main).taskId;
    dialogIds.set(main, { title, id });
    return id;
  };

  const flush = (id: string): void => {
    const edit = pending.get(id);
    if (!edit) return;
    window.clearTimeout(edit.timer);
    pending.delete(id);
    save(id, { note: edit.note }, edit.name);
  };

  const autoGrow = (area: HTMLTextAreaElement) => {
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight + 2, 480)}px`;
  };

  const renderNoteBox = (box: HTMLElement, id: string, main: HTMLElement): void => {
    const note = pending.get(id)?.note ?? marks[id]?.note ?? '';
    let area = box.querySelector<HTMLTextAreaElement>('textarea');
    const open = Boolean(note) || box.dataset.open === '1' || focusNoteOf === id;
    if (!open) {
      if (area || !box.querySelector('.okt-bm-note__add')) {
        const add = el('button', 'okt-bm-note__add');
        add.type = 'button';
        add.innerHTML = `${svg(NOTE_PATH, 14)}<span>Añadir una nota privada</span>`;
        add.title = 'Solo tú la ves; se guarda en este navegador';
        add.addEventListener('click', () => {
          box.dataset.open = '1';
          renderNoteBox(box, id, main);
          box.querySelector('textarea')?.focus();
        });
        box.replaceChildren(add);
      }
      return;
    }
    if (!area) {
      const head = el('div', 'okt-bm-note__head');
      area = el('textarea', 'okt-bm-note__text');
      const noteArea = area;
      head.append(
        el('span', 'okt-bm-note__label', 'Nota privada'),
        el('span', 'okt-bm-note__hint', 'Solo la ves tú · se guarda en este navegador'),
        // Shown while Selector de emoji is on.
        createEmojiButton(() => noteArea, 'okt-bm-note__emoji'),
      );
      area.rows = 2;
      area.placeholder = 'Apuntes, recordatorios, dudas… Nadie más la ve.';
      area.spellcheck = true;
      area.value = note;
      const textarea = area;
      textarea.addEventListener('input', () => {
        autoGrow(textarea);
        const name = (main.querySelector('.taskDetails-name')?.textContent ?? '').trim();
        const prev = pending.get(id);
        if (prev) window.clearTimeout(prev.timer);
        pending.set(id, {
          note: textarea.value,
          name,
          timer: window.setTimeout(() => flush(id), SAVE_DELAY),
        });
      });
      textarea.addEventListener('blur', () => {
        flush(id);
        if (!textarea.value.trim()) {
          delete box.dataset.open;
          renderNoteBox(box, id, main);
        }
      });
      // KanbanFlow's own shortcuts must not see the typing (Escape still closes).
      for (const type of ['keydown', 'keypress', 'keyup'] as const) {
        textarea.addEventListener(type, (e) => {
          if ((e as KeyboardEvent).key !== 'Escape') e.stopPropagation();
        });
      }
      box.replaceChildren(head, textarea);
      requestAnimationFrame(() => autoGrow(textarea));
    } else if (document.activeElement !== area && !pending.has(id) && area.value !== note) {
      area.value = note;
      autoGrow(area);
    }
    if (focusNoteOf === id) {
      focusNoteOf = null;
      const target = area;
      requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(target.value.length, target.value.length);
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }
  };

  const decorateDialog = (main: HTMLElement): void => {
    if (!loaded) return;
    const close = main.querySelector<HTMLElement>(`:scope > ${TASK_CLOSE_SELECTOR}`);
    const id = taskIdOf(main);
    if (!close || !id) return;

    const starred = Boolean(marks[id]?.star);
    const btn = ensureTaskHeaderButton(close, HEAD_BUTTON_ID, 3, (created) => {
      created.classList.add('okt-bm-headstar');
      created.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const current = taskIdOf(main);
        if (current) toggleStar(current, (main.querySelector('.taskDetails-name')?.textContent ?? '').trim());
      });
    });
    if (btn.getAttribute('aria-pressed') !== String(starred) || !btn.firstChild) {
      btn.innerHTML = svg(STAR_PATH, 17);
      btn.setAttribute('aria-pressed', String(starred));
      btn.title = starred ? 'Quitar la marca (solo tú la ves)' : 'Marcar la tarea (solo tú la ves)';
      btn.setAttribute('aria-label', btn.title);
    }

    let box = main.querySelector<HTMLElement>(`:scope > .${NOTE_BOX_CLASS}`);
    if (box && box.dataset.task !== id) {
      const old = box.dataset.task;
      if (old) flush(old);
      box.remove();
      box = null;
    }
    if (!box) {
      box = el('div', NOTE_BOX_CLASS);
      box.setAttribute('data-okt', 'bookmark-note');
      box.dataset.task = id;
      const anchor =
        main.querySelector(':scope > .taskDetails-descriptionSection') ??
        main.querySelector(':scope > .taskDetails-properties')?.nextElementSibling ??
        null;
      main.insertBefore(box, anchor);
    }
    renderNoteBox(box, id, main);
  };

  const decorateDialogs = (mains: HTMLElement[]) => mains.forEach(decorateDialog);

  // ── Header button and list ──────────────────────────────────────────────

  const onBoard = () =>
    Object.entries(marks)
      .map(([id, mark]) => ({ id, mark, card: cardOf(id) }))
      .filter((x) => x.card);

  const applyFilter = (): void => {
    root.toggleAttribute(FILTER_ATTR, filter);
  };

  const syncButtons = (): void => {
    const count = onBoard().filter((x) => x.mark.star).length;
    for (const btn of document.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`)) {
      const badge = btn.querySelector<HTMLElement>('.okt-bm-count');
      const text = count ? String(count) : '';
      if (badge && badge.textContent !== text) badge.textContent = text;
      btn.classList.toggle('okt-bm-toggle--filter', filter);
      btn.title = `Marcadores y notas privadas${count ? ` · ${count} marcadas` : ''}${
        filter ? ' · atenuando el resto' : ''
      }`;
    }
  };

  const columnOf = (card: HTMLElement): string => getColumnNames()[getCardColumnIndex(card)] ?? '';

  const listRow = (id: string, mark: Bookmark, card: HTMLElement | null): HTMLElement => {
    const row = el('div', 'okt-bm-row');
    const main = card ? el('button', 'okt-bm-row__main') : el('a', 'okt-bm-row__main');
    if (main instanceof HTMLButtonElement) {
      main.type = 'button';
      main.addEventListener('click', () => {
        closePanel();
        openTask(id);
      });
    } else {
      main.href = `${TASK_URL}${id}`;
      main.target = '_blank';
      main.rel = 'noopener noreferrer';
    }
    const name = (card ? cardName(card) : '') || mark.name || 'Tarea sin nombre';
    main.title = card ? `Abrir «${name}»` : `Abrir «${name}» en otra pestaña`;
    const title = el('span', 'okt-bm-row__name', name);
    const meta = el('span', 'okt-bm-row__meta', card ? columnOf(card) : 'en otro tablero o archivada');
    main.append(title, meta);
    if (mark.note) main.append(el('span', 'okt-bm-row__note', preview(mark.note, 140).replace(/\s+/g, ' ')));
    row.append(main);
    const star = el('button', 'okt-bm-row__star');
    star.type = 'button';
    star.innerHTML = svg(STAR_PATH, 15);
    star.setAttribute('aria-pressed', String(Boolean(mark.star)));
    star.title = mark.star ? 'Quitar la marca' : 'Marcar';
    star.setAttribute('aria-label', star.title);
    star.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleStar(id, name);
    });
    row.append(star);
    return row;
  };

  const renderPanel = (): void => {
    if (!panel) return;
    const here = onBoard().sort(
      (a, b) => Number(Boolean(b.mark.star)) - Number(Boolean(a.mark.star)) || b.mark.updatedAt - a.mark.updatedAt,
    );
    const ids = new Set(here.map((x) => x.id));
    const elsewhere = Object.entries(marks)
      .filter(([id]) => !ids.has(id))
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt);

    const head = el('div', 'okt-bm-panel__head');
    head.append(el('div', 'okt-bm-panel__title', 'Marcadores y notas'));
    head.append(el('div', 'okt-bm-panel__sub', 'Solo los ves tú, en este navegador.'));

    const toggle = el('label', 'okt-bm-panel__filter');
    const check = el('input', '');
    check.type = 'checkbox';
    check.checked = filter;
    check.addEventListener('change', () => {
      filter = check.checked;
      writeFilter(filter);
      applyFilter();
      syncButtons();
    });
    toggle.append(check, ' Atenuar las tarjetas sin marcar');

    const body = el('div', 'okt-bm-panel__body');
    const section = (title: string, rows: HTMLElement[]) => {
      const box = el('section', 'okt-bm-panel__section');
      const label = el('div', 'okt-bm-panel__sectionTitle', title);
      label.append(el('span', 'okt-bm-panel__count', String(rows.length)));
      box.append(label, ...rows);
      return box;
    };
    if (here.length) body.append(section('En este tablero', here.map((x) => listRow(x.id, x.mark, x.card))));
    if (elsewhere.length) {
      body.append(section('En otros tableros o archivadas', elsewhere.map(([id, mark]) => listRow(id, mark, null))));
    }
    if (!here.length && !elsewhere.length) {
      body.append(
        el(
          'p',
          'okt-bm-panel__empty',
          'Aún no hay nada. Pasa el ratón por una tarjeta y pulsa la estrella, o abre una tarea y añade una nota privada.',
        ),
      );
    } else if (filter && !here.some((x) => x.mark.star)) {
      body.prepend(el('p', 'okt-bm-panel__empty', 'Ninguna tarjeta marcada en este tablero: todas se ven atenuadas.'));
    }
    panel.replaceChildren(head, toggle, body);
  };

  const placePanel = (): void => {
    const button = document.querySelector<HTMLElement>(`.${BUTTON_CLASS}`);
    if (!panel || !button) return;
    const box = button.getBoundingClientRect();
    const width = panel.offsetWidth;
    panel.style.left = `${Math.min(Math.max(8, box.right - width), window.innerWidth - width - 8)}px`;
    panel.style.top = `${box.bottom + 8}px`;
  };

  const closePanel = (): void => {
    panel?.remove();
    panel = null;
    document.querySelector(`.${BUTTON_CLASS}`)?.setAttribute('aria-expanded', 'false');
  };

  const togglePanel = (): void => {
    if (panel) return closePanel();
    panel = el('div', PANEL_CLASS);
    panel.setAttribute('data-okt', 'bookmarks');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Marcadores y notas');
    document.body.append(panel);
    renderPanel();
    placePanel();
    document.querySelector(`.${BUTTON_CLASS}`)?.setAttribute('aria-expanded', 'true');
  };

  const addButton = (containers: HTMLElement[]): void => {
    for (const container of containers) {
      if (container.querySelector(`:scope > .${BUTTON_CLASS}`)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `boardHeader-shortcut okt-header-btn ${BUTTON_CLASS}`;
      btn.setAttribute('data-okt', 'bookmarks');
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = `${svg(STAR_PATH, 18)}<span class="okt-bm-count"></span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanel();
      });
      container.appendChild(btn);
    }
    syncButtons();
  };

  const onDocClick = (e: MouseEvent): void => {
    if (!panel) return;
    const target = e.target as Node;
    if (panel.contains(target) || document.querySelector(`.${BUTTON_CLASS}`)?.contains(target)) return;
    closePanel();
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && panel) {
      e.stopPropagation();
      closePanel();
    }
  };

  // ── Wiring ──────────────────────────────────────────────────────────────

  const renderAll = (): void => {
    decorateCards([...document.querySelectorAll<HTMLElement>('.task[data-taskid]')]);
    decorateDialogs([...document.querySelectorAll<HTMLElement>('.taskDetails-main')]);
    syncButtons();
    if (panel) renderPanel();
  };

  const flushAll = () => [...pending.keys()].forEach(flush);

  applyFilter();
  const unwatchCards = watchElements('.task[data-taskid]', (cards) => {
    decorateCards(cards);
    syncButtons();
  });
  const unwatchDialogs = watchElements('.taskDetails-main', decorateDialogs);
  const unwatchHeader = watchElements(HEADER_SELECTOR, addButton);
  const unwatchStore = watchBookmarks((all) => {
    marks = all;
    renderAll();
  });
  void readBookmarks()
    .then((all) => {
      marks = all;
      loaded = true;
      renderAll();
    })
    .catch((err) => console.warn('[OpoKanbanTools] Bookmarks not loaded', err));
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', placePanel);
  window.addEventListener('pagehide', flushAll);

  return () => {
    flushAll();
    unwatchCards();
    unwatchDialogs();
    unwatchHeader();
    unwatchStore();
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', placePanel);
    window.removeEventListener('pagehide', flushAll);
    closePanel();
    removeTaskHeaderButtons(HEAD_BUTTON_ID);
    document
      .querySelectorAll(`.${STAR_CLASS}, .${NOTE_ICON_CLASS}, .${NOTE_BOX_CLASS}, .${BUTTON_CLASS}`)
      .forEach((n) => n.remove());
    document.querySelectorAll(`.${NOTE_LINE_CLASS}`).forEach((n) => removeCardBadge(n));
    document.querySelectorAll(`[${CARD_ATTR}]`).forEach((n) => n.removeAttribute(CARD_ATTR));
    root.removeAttribute(FILTER_ATTR);
    removeStyle();
  };
}
