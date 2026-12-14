import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './okrTasks.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const STORAGE_KEY = 'okt-okr-filter';
/** Space-separated objectives of the card (`metodo jueces`). */
const CARD_ATTR = 'data-okt-okr';
/** The card passes the active filter. */
const MATCH_ATTR = 'data-okt-okr-match';
const LABEL_ATTR = 'data-okt-okr-label';
/** Text of the badge drawn on the card's top-left corner (CSS `attr()`). */
const BADGE_ATTR = 'data-okt-okr-badge';
const ROOT_ATTR = 'data-okt-okr-filter';
const COLOR_VAR = '--okt-okr';

/** Filter values: all cards, any OKR, no OKR, or one objective. */
const ALL = '';
const ANY = '*';
const NONE = '-';

/** Distinct hues readable on light and dark cards (as in Colores de etiquetas). */
const PALETTE = [
  '#8b5cf6',
  '#10b981',
  '#f97316',
  '#3b82f6',
  '#ec4899',
  '#06b6d4',
  '#eab308',
  '#6366f1',
  '#14b8a6',
  '#a855f7',
  '#84cc16',
  '#ef4444',
];

export type OkrTasksOptions = {
  /** Label prefix marking OKR tasks, lowercase (`okr:`). */
  prefix: string;
  /** Color stripe + tint on OKR cards (otherwise only the label stands out). */
  highlight: boolean;
  /** How the filter treats cards that do not pass: `dim` or `hide`. */
  style: 'dim' | 'hide';
  /** Explicit colors by objective (`metodo` → `#10b981`), lowercase keys. */
  colors: Map<string, string>;
};

const TARGET_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>`;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function readStored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ALL;
  } catch {
    return ALL;
  }
}

function writeStored(value: string): void {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the filter still works for this page view.
  }
}

function labelText(el: Element): string {
  return (el.textContent ?? '').trim().toLowerCase();
}

/**
 * "Tareas OKR": cards with an OKR label (`okr:<objective>`) get their
 * objective's color (stripe, tint and a target pill on the label), and a
 * board header button filters the board by OKR: only OKR tasks, one
 * objective, or tasks without OKR. Labels are read from the live cards.
 */
export function mountOkrTasks(options: OkrTasksOptions): () => void {
  const removeStyle = mountStyle('okr-tasks-style', css);
  const root = document.documentElement;
  const prefix = options.prefix;
  let filter = readStored();
  let menu: HTMLElement | null = null;

  const colorOf = (objective: string): string =>
    options.colors.get(objective) ?? PALETTE[hash(objective) % PALETTE.length]!;

  const objectivesOf = (card: HTMLElement): string[] =>
    (card.getAttribute(CARD_ATTR) ?? '').split(' ').filter(Boolean);

  const passes = (objectives: string[]): boolean => {
    if (filter === ANY) return objectives.length > 0;
    if (filter === NONE) return objectives.length === 0;
    return objectives.includes(filter);
  };

  const setMatch = (card: HTMLElement): void => {
    const match = filter !== ALL && passes(objectivesOf(card));
    if (card.hasAttribute(MATCH_ATTR) !== match) card.toggleAttribute(MATCH_ATTR, match);
  };

  const decorateCard = (card: HTMLElement): void => {
    const objectives: string[] = [];
    for (const label of card.querySelectorAll<HTMLElement>('.task-label')) {
      const text = labelText(label);
      const isOkr = text.startsWith(prefix) && text.length > prefix.length;
      if (!isOkr) {
        if (label.hasAttribute(LABEL_ATTR)) {
          label.removeAttribute(LABEL_ATTR);
          label.style.removeProperty(COLOR_VAR);
        }
        continue;
      }
      const objective = text.slice(prefix.length).trim();
      if (!objectives.includes(objective)) objectives.push(objective);
      const color = colorOf(objective);
      if (label.getAttribute(LABEL_ATTR) !== objective) label.setAttribute(LABEL_ATTR, objective);
      if (label.style.getPropertyValue(COLOR_VAR) !== color) label.style.setProperty(COLOR_VAR, color);
    }

    const value = objectives.join(' ');
    if (value) {
      if (card.getAttribute(CARD_ATTR) !== value) card.setAttribute(CARD_ATTR, value);
      const badge = `OKR · ${objectives.join(' · ')}`;
      if (card.getAttribute(BADGE_ATTR) !== badge) card.setAttribute(BADGE_ATTR, badge);
      const color = colorOf(objectives[0]!);
      if (card.style.getPropertyValue(COLOR_VAR) !== color) card.style.setProperty(COLOR_VAR, color);
    } else if (card.hasAttribute(CARD_ATTR)) {
      card.removeAttribute(CARD_ATTR);
      card.removeAttribute(BADGE_ATTR);
      card.style.removeProperty(COLOR_VAR);
    }
    setMatch(card);
  };

  const cards = () => document.querySelectorAll<HTMLElement>(CARD_SELECTOR);

  /** Objectives on the board now, with their card counts. */
  const census = () => {
    const byObjective = new Map<string, number>();
    let okr = 0;
    let total = 0;
    for (const card of cards()) {
      total++;
      const objectives = objectivesOf(card);
      if (objectives.length) okr++;
      for (const o of objectives) byObjective.set(o, (byObjective.get(o) ?? 0) + 1);
    }
    return {
      total,
      okr,
      objectives: [...byObjective.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')),
    };
  };

  const filterLabel = (value: string): string =>
    value === ANY
      ? 'solo tareas OKR'
      : value === NONE
        ? 'tareas sin OKR'
        : `OKR ${value}`;

  const syncButton = (btn: HTMLButtonElement): void => {
    const active = filter !== ALL;
    const label = active
      ? `Filtro OKR: ${filterLabel(filter)}. Pulsa para cambiarlo.`
      : 'Filtrar el tablero por OKR';
    btn.setAttribute('aria-pressed', String(active));
    if (btn.title !== label) btn.title = label;
    const color = active && filter !== ANY && filter !== NONE ? colorOf(filter) : '';
    if (btn.style.getPropertyValue(COLOR_VAR) !== color) {
      if (color) btn.style.setProperty(COLOR_VAR, color);
      else btn.style.removeProperty(COLOR_VAR);
    }
  };

  const apply = (): void => {
    if (filter !== ALL) root.setAttribute(ROOT_ATTR, options.style);
    else root.removeAttribute(ROOT_ATTR);
    cards().forEach(setMatch);
    document.querySelectorAll<HTMLButtonElement>('.okt-okr-toggle').forEach(syncButton);
  };

  const setFilter = (value: string): void => {
    filter = value;
    writeStored(value);
    apply();
  };

  const closeMenu = (): void => {
    if (!menu) return;
    menu.remove();
    menu = null;
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', closeMenu);
  };

  function onOutside(e: MouseEvent): void {
    const target = e.target as Node | null;
    if (menu?.contains(target) || (target as Element | null)?.closest?.('.okt-okr-toggle')) return;
    closeMenu();
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu();
    }
  }

  const option = (value: string, text: string, count: number, color?: string): HTMLElement => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'okt-okr-menu__item';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(filter === value));
    const dot = document.createElement('span');
    dot.className = 'okt-okr-menu__dot';
    if (color) dot.style.setProperty(COLOR_VAR, color);
    else dot.classList.add('okt-okr-menu__dot--plain');
    const name = document.createElement('span');
    name.className = 'okt-okr-menu__name';
    name.textContent = text;
    const num = document.createElement('span');
    num.className = 'okt-okr-menu__count';
    num.textContent = String(count);
    item.append(dot, name, num);
    item.addEventListener('click', () => {
      setFilter(value);
      closeMenu();
    });
    return item;
  };

  const openMenu = (btn: HTMLButtonElement): void => {
    closeMenu();
    const { total, okr, objectives } = census();
    menu = document.createElement('div');
    menu.className = 'okt-okr-menu';
    menu.setAttribute('data-okt', 'okr-tasks');
    menu.setAttribute('role', 'menu');

    const title = document.createElement('div');
    title.className = 'okt-okr-menu__title';
    title.textContent = 'Filtrar por OKR';
    menu.append(
      title,
      option(ALL, 'Todas las tareas', total),
      option(ANY, 'Solo tareas OKR', okr),
    );
    if (objectives.length) {
      const sep = document.createElement('div');
      sep.className = 'okt-okr-menu__sep';
      menu.append(sep);
      for (const [objective, count] of objectives) {
        menu.append(option(objective, objective, count, colorOf(objective)));
      }
    }
    // An objective chosen earlier that no card shows now stays selectable.
    if (filter && filter !== ANY && filter !== NONE && !objectives.some(([o]) => o === filter)) {
      menu.append(option(filter, filter, 0, colorOf(filter)));
    }
    const sep = document.createElement('div');
    sep.className = 'okt-okr-menu__sep';
    menu.append(sep, option(NONE, 'Sin OKR', total - okr));

    document.body.appendChild(menu);
    const rect = btn.getBoundingClientRect();
    const width = menu.offsetWidth;
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)))}px`;
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', closeMenu);
    menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  };

  const ensureButton = (container: HTMLElement): void => {
    if (container.querySelector(':scope > .okt-okr-toggle')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'boardHeader-shortcut okt-okr-toggle';
    btn.setAttribute('data-okt', 'okr-tasks');
    btn.setAttribute('aria-haspopup', 'menu');
    btn.innerHTML = TARGET_ICON;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (menu) closeMenu();
      else openMenu(btn);
    });
    syncButton(btn);
    container.appendChild(btn);
  };

  if (options.highlight) root.setAttribute('data-okt-okr-highlight', '');

  const unwatchCards = watchElements(CARD_SELECTOR, (els) => els.forEach(decorateCard));
  const unwatchHeader = watchElements(HEADER_SELECTOR, (els) => els.forEach(ensureButton));
  // Other tabs on the same board stay in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    filter = e.newValue ?? ALL;
    apply();
  };
  window.addEventListener('storage', onStorage);
  apply();

  return () => {
    closeMenu();
    window.removeEventListener('storage', onStorage);
    unwatchCards();
    unwatchHeader();
    removeStyle();
    root.removeAttribute(ROOT_ATTR);
    root.removeAttribute('data-okt-okr-highlight');
    document.querySelectorAll('.okt-okr-toggle').forEach((el) => el.remove());
    document
      .querySelectorAll<HTMLElement>(`[${CARD_ATTR}], [${LABEL_ATTR}], [${MATCH_ATTR}]`)
      .forEach((el) => {
        el.removeAttribute(CARD_ATTR);
        el.removeAttribute(BADGE_ATTR);
        el.removeAttribute(LABEL_ATTR);
        el.removeAttribute(MATCH_ATTR);
        el.style.removeProperty(COLOR_VAR);
      });
  };
}
