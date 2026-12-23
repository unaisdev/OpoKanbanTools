import { getBoardData, getCardColumnIndex, getColumnNames } from '@/src/inject/boardData';
import { mountStyle } from '@/src/inject/domWatcher';
import { membersOf } from '../estimate-summary/estimateSummary';
import css from './quickSearch.css?inline';

const OVERLAY_CLASS = 'okt-qs';
const MAX_RESULTS = 40;
const RECENT_MAX = 8;
const TASK_URL = 'https://kanbanflow.com/t/';

export type QuickSearchOptions = {
  /** Lowercase column names left out of the results (e.g. done). */
  excludeColumns: Set<string>;
  /** Also open with `/` (outside text fields). */
  slash: boolean;
};

type Entry = {
  id: string;
  name: string;
  column: string;
  swimlane: string;
  labels: string[];
  people: string[];
  color: string;
  /** Normalized text of the name, and of everything else. */
  nameKey: string;
  restKey: string;
};

/** Lowercase, without accents: `Acción` → `accion`. */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
}

const recentKey = () => `okt-qs-recent:${location.pathname}`;

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey()) ?? '[]');
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function pushRecent(id: string): void {
  try {
    const list = [id, ...readRecent().filter((x) => x !== id)].slice(0, RECENT_MAX);
    localStorage.setItem(recentKey(), JSON.stringify(list));
  } catch {
    // Storage blocked: no recent list.
  }
}

/** Every card on the board (collapsed swimlanes and Done groups included). */
function collectEntries(options: QuickSearchOptions): Entry[] {
  const columns = getColumnNames();
  const users = getBoardData()?.users;
  const photos = new Map<string, string>();
  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (const card of document.querySelectorAll<HTMLElement>('.task[data-taskid]')) {
    const id = card.dataset.taskid ?? '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const column = columns[getCardColumnIndex(card)] ?? '';
    if (options.excludeColumns.has(column.trim().toLowerCase())) continue;
    const name = (card.querySelector('.task-name')?.textContent ?? '').trim();
    const swimlane = (
      card.closest('tr')?.querySelector('.board-swimlane-name')?.textContent ?? ''
    ).trim();
    const labels = Array.from(card.querySelectorAll('.task-label'))
      .map((el) => (el.textContent ?? '').trim())
      .filter(Boolean);
    const people = membersOf(card, photos)
      .map((uid) => users?.get(uid)?.fullName ?? '')
      .filter(Boolean);
    const color = /\btaskColor-([a-z]+)/.exec(card.className)?.[1] ?? '';
    entries.push({
      id,
      name,
      column,
      swimlane,
      labels,
      people,
      color,
      nameKey: normalize(name),
      restKey: normalize([id, column, swimlane, ...labels, ...people].join(' ')),
    });
  }
  return entries;
}

/**
 * Every word must appear in the task (name, labels, people, column,
 * swimlane or id). Matches in the name rank first, at a word start better.
 */
function rank(entries: Entry[], query: string): Entry[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: Array<{ entry: Entry; score: number }> = [];
  for (const entry of entries) {
    let score = 0;
    let ok = true;
    for (const word of words) {
      const at = entry.nameKey.indexOf(word);
      if (at >= 0) {
        score += at === 0 ? 30 : /[\s[\](\-:/]/.test(entry.nameKey[at - 1] ?? '') ? 20 : 10;
      } else if (entry.restKey.includes(word)) {
        score += entry.id.toLowerCase() === word ? 40 : 5;
      } else {
        ok = false;
        break;
      }
    }
    if (ok) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_RESULTS).map((s) => s.entry);
}

/** Name with the query words wrapped in <mark>. */
function highlighted(name: string, query: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const key = normalize(name);
  // Normalizing can change length (rare ligatures): then no highlight.
  if (!words.length || key.length !== name.length) {
    fragment.append(name);
    return fragment;
  }
  const marks = new Array<boolean>(name.length).fill(false);
  for (const word of words) {
    let at = key.indexOf(word);
    while (at >= 0) {
      for (let i = at; i < at + word.length; i++) marks[i] = true;
      at = key.indexOf(word, at + word.length);
    }
  }
  let i = 0;
  while (i < name.length) {
    const on = marks[i];
    let j = i;
    while (j < name.length && marks[j] === on) j++;
    const text = name.slice(i, j);
    if (on) {
      const mark = document.createElement('mark');
      mark.textContent = text;
      fragment.append(mark);
    } else {
      fragment.append(text);
    }
    i = j;
  }
  return fragment;
}

/**
 * Global search (⌘K / Ctrl+K): a palette over every task of the board,
 * also those in collapsed swimlanes and Done groups. Enter opens the task,
 * ⌘/Ctrl+Enter opens it in a new tab.
 */
export function mountQuickSearch(options: QuickSearchOptions): () => void {
  const removeStyle = mountStyle('quick-search-style', css);
  let overlay: HTMLElement | null = null;

  const openTask = (id: string, newTab: boolean): void => {
    close();
    pushRecent(id);
    if (newTab) {
      window.open(`${TASK_URL}${id}`, '_blank', 'noopener');
      return;
    }
    const card = document.querySelector<HTMLElement>(`.task[data-taskid="${id}"]`);
    (card?.querySelector<HTMLElement>('.task-name') ?? card)?.click();
  };

  const close = (): void => {
    overlay?.remove();
    overlay = null;
  };

  const open = (): void => {
    if (overlay) {
      overlay.querySelector('input')?.select();
      return;
    }
    const entries = collectEntries(options);
    const byId = new Map(entries.map((e) => [e.id, e]));
    let results: Entry[] = [];
    let active = 0;

    overlay = document.createElement('div');
    overlay.className = OVERLAY_CLASS;
    overlay.setAttribute('data-okt', 'quick-search');
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });

    const dialog = document.createElement('div');
    dialog.className = `${OVERLAY_CLASS}__dialog`;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', 'Buscar tareas');

    const input = document.createElement('input');
    input.type = 'search';
    input.className = `${OVERLAY_CLASS}__input`;
    input.placeholder = `Buscar entre ${entries.length} tareas: título, etiqueta, persona, columna o ID`;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'okt-qs-list');
    input.autocomplete = 'off';
    input.spellcheck = false;

    const list = document.createElement('ul');
    list.className = `${OVERLAY_CLASS}__list`;
    list.id = 'okt-qs-list';
    list.setAttribute('role', 'listbox');

    const footer = document.createElement('div');
    footer.className = `${OVERLAY_CLASS}__footer`;
    footer.textContent = '↑↓ moverse · Enter abrir · ⌘/Ctrl+Enter en otra pestaña · Esc cerrar';

    const setActive = (index: number): void => {
      if (!results.length) return;
      active = (index + results.length) % results.length;
      list.querySelectorAll('[role="option"]').forEach((el, i) => {
        el.setAttribute('aria-selected', String(i === active));
        if (i === active) {
          input.setAttribute('aria-activedescendant', el.id);
          (el as HTMLElement).scrollIntoView({ block: 'nearest' });
        }
      });
    };

    const render = (): void => {
      const query = input.value.trim();
      const recent = !query;
      results = recent
        ? readRecent()
            .map((id) => byId.get(id))
            .filter((e): e is Entry => Boolean(e))
        : rank(entries, query);
      active = 0;
      list.replaceChildren();

      const heading = document.createElement('li');
      heading.className = `${OVERLAY_CLASS}__heading`;
      heading.setAttribute('role', 'presentation');
      if (recent) {
        heading.textContent = results.length
          ? 'Abiertas recientemente'
          : 'Escribe para buscar en todo el tablero, también en carriles plegados y en Done.';
      } else {
        heading.textContent = results.length
          ? `${results.length}${results.length === MAX_RESULTS ? '+' : ''} resultados`
          : 'Sin resultados.';
      }
      list.append(heading);

      results.forEach((entry, i) => {
        const item = document.createElement('li');
        item.className = `${OVERLAY_CLASS}__item`;
        item.id = `okt-qs-${entry.id}`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(i === 0));
        item.addEventListener('mousemove', () => {
          if (active !== i) setActive(i);
        });
        item.addEventListener('click', (e) => openTask(entry.id, e.metaKey || e.ctrlKey));

        const dot = document.createElement('span');
        dot.className = `${OVERLAY_CLASS}__dot taskColor-${entry.color || 'yellow'}`;
        dot.setAttribute('aria-hidden', 'true');

        const main = document.createElement('span');
        main.className = `${OVERLAY_CLASS}__main`;
        const name = document.createElement('span');
        name.className = `${OVERLAY_CLASS}__name`;
        name.append(highlighted(entry.name || '(sin título)', query));
        const meta = document.createElement('span');
        meta.className = `${OVERLAY_CLASS}__meta`;
        meta.textContent = [entry.column, entry.swimlane, entry.people.join(', ')]
          .filter(Boolean)
          .join(' · ');
        main.append(name, meta);
        if (entry.labels.length) {
          const labels = document.createElement('span');
          labels.className = `${OVERLAY_CLASS}__labels`;
          for (const text of entry.labels.slice(0, 6)) {
            const pill = document.createElement('span');
            pill.className = `${OVERLAY_CLASS}__label`;
            pill.textContent = text;
            labels.append(pill);
          }
          main.append(labels);
        }
        item.append(dot, main);
        list.append(item);
      });
      if (results.length) setActive(0);
    };

    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
        e.preventDefault();
        setActive(active + 1);
      } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
        e.preventDefault();
        setActive(active - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const entry = results[active];
        if (entry) openTask(entry.id, e.metaKey || e.ctrlKey);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
      // Keep KanbanFlow's own shortcuts out of the palette.
      e.stopPropagation();
    });

    dialog.append(input, list, footer);
    overlay.append(dialog);
    document.body.append(overlay);
    render();
    input.focus();
  };

  const onKey = (e: KeyboardEvent): void => {
    const mod = e.metaKey || e.ctrlKey;
    const shortcut =
      (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') ||
      (options.slash && !mod && !e.altKey && e.key === '/');
    if (!shortcut || e.isComposing) return;
    // ⌘K inside text fields stays theirs (links in the visual editor…).
    if (isEditable(e.target) && !overlay?.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    open();
  };

  // Recent list also follows tasks opened from the board itself.
  const onClick = (e: MouseEvent): void => {
    const card = (e.target as Element | null)?.closest?.<HTMLElement>('.task[data-taskid]');
    if (card?.dataset.taskid && !overlay) pushRecent(card.dataset.taskid);
  };

  document.addEventListener('keydown', onKey, true);
  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('click', onClick, true);
    close();
    removeStyle();
  };
}
