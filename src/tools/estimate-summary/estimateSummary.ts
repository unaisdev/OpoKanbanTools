import {
  getBoardData,
  getCardColumnIndex,
  getColumnNames,
  getCurrentUserId,
} from '@/src/inject/boardData';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { parseTaskTime } from '../time-progress/timeProgress';
import css from './estimateSummary.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const HEADER_SELECTOR = '.boardHeader';
const BAR_CLASS = 'okt-est';
const UNASSIGNED = '';
/** Quick choices made from the bar's menu (they override Options). */
const PREFS_KEY = 'okt-estimate-summary';
const FILTER_ATTR = 'data-okt-est-filter';
const HIGHLIGHT_ATTR = 'data-okt-est-hl';

export type EstimateMetric = 'estimate' | 'remaining' | 'spent';
export type EstimateView = 'all' | 'me' | 'chosen';
export type EstimateSort = 'hours' | 'name' | 'me';

export type EstimateSummaryOptions = {
  /** Column names (lowercase) left out of the sums, e.g. `done`. */
  excludeColumns: Set<string>;
  /** Hours estimated, still pending (estimate − spent) or logged. */
  metric: EstimateMetric;
  /** A task with several members counts its hours once, split between them. */
  split: boolean;
  /** Hours from which a person's chip is flagged; 0 = no limit. */
  capacity: number;
  /** First names beside the avatars (otherwise only in the tooltip). */
  names: boolean;
  /** Who gets a chip: everyone, only me, or the people chosen in the menu. */
  view: EstimateView;
  sort: EstimateSort;
  /** Start with the bar folded (total and my chip). */
  collapsed: boolean;
  hideUnassigned: boolean;
  /** Clicking a chip highlights that person's cards on the board. */
  clickFilter: boolean;
};

/** Menu choices saved in this browser; missing keys follow Options. */
type Prefs = Partial<{
  metric: EstimateMetric;
  view: EstimateView;
  sort: EstimateSort;
  names: boolean;
  collapsed: boolean;
  hideUnassigned: boolean;
  chosen: string[];
}>;

type Person = {
  id: string;
  estimate: number;
  spent: number;
  remaining: number;
  tasks: number;
  unestimated: number;
  /** Column name → seconds of the current metric. */
  byColumn: Map<string, number>;
};

const METRIC_LABEL: Record<EstimateMetric, string> = {
  estimate: 'Estimadas',
  remaining: 'Pendientes',
  spent: 'Registradas',
};

const TOTAL_TITLE: Record<EstimateMetric, string> = {
  estimate: 'Horas estimadas en el tablero',
  remaining: 'Horas pendientes (estimado − registrado) en el tablero',
  spent: 'Horas registradas en el tablero',
};

function hoursText(seconds: number): string {
  const hours = seconds / 3600;
  const rounded = hours >= 10 ? Math.round(hours) : Math.round(hours * 10) / 10;
  return `${String(rounded).replace('.', ',')}h`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/**
 * Members of a card. Photo avatars carry the user id (`avatarimg_<id>_…`);
 * default avatars do not, and a running timer replaces them all with the
 * timer's avatar: then the members come from the page snapshot.
 */
export function membersOf(card: HTMLElement, photos: Map<string, string>): string[] {
  const ids = new Set<string>();
  let unknown = 0;
  let timer = false;
  for (const avatar of card.querySelectorAll<HTMLElement>('.task-avatar')) {
    if (avatar.classList.contains('task-timerAvatar')) {
      timer = true;
      continue;
    }
    const photo = /\b(avatarimg_([A-Za-z0-9]+)_\S+)/.exec(avatar.className);
    if (photo?.[1] && photo[2]) {
      ids.add(photo[2]);
      if (!photos.has(photo[2])) photos.set(photo[2], photo[1]);
    } else {
      unknown++;
    }
  }
  if (unknown || (timer && !ids.size)) {
    const snapshot = getBoardData()?.tasks.get(card.dataset.taskid ?? '')?.memberIds;
    if (snapshot?.length) return snapshot;
  }
  return [...ids];
}

function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Prefs) : {};
  } catch {
    return {};
  }
}

function writePrefs(prefs: Prefs): void {
  try {
    if (Object.keys(prefs).length) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    else localStorage.removeItem(PREFS_KEY);
  } catch {
    /* storage full or blocked: the choice lasts until reload */
  }
}

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_FOLD = svg('<path d="m15 6-6 6 6 6"/>');
const ICON_UNFOLD = svg('<path d="m9 6 6 6-6 6"/>');
const ICON_MENU = svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>');

/**
 * "Horas por persona": chips in the board header with the hours estimated
 * (pending or logged) on each person's cards, from the live cards. The bar
 * folds, has a menu with quick view choices (saved in this browser) and a
 * click on a chip highlights that person's cards.
 */
export function mountEstimateSummary(options: EstimateSummaryOptions): () => void {
  const removeStyle = mountStyle('estimate-summary-style', css);
  const root = document.documentElement;
  const me = getCurrentUserId();
  /** userId → `avatarimg_…` class, to draw the chip's photo. */
  const photos = new Map<string, string>();
  let prefs = readPrefs();
  let lastKey = '';
  /** Person whose cards are highlighted (null: none). */
  let filter: string | null = null;
  let menu: HTMLElement | null = null;
  let allPeople: Person[] = [];

  const setting = <K extends keyof Prefs & keyof EstimateSummaryOptions>(key: K) =>
    (prefs[key] ?? options[key]) as EstimateSummaryOptions[K];

  const updatePrefs = (patch: Prefs) => {
    prefs = { ...prefs, ...patch };
    for (const key of Object.keys(prefs) as Array<keyof Prefs>) {
      if (prefs[key] === undefined) delete prefs[key];
    }
    writePrefs(prefs);
    render(true);
  };

  const metricOf = (p: Person, metric: EstimateMetric) =>
    metric === 'remaining' ? p.remaining : metric === 'spent' ? p.spent : p.estimate;

  const compute = (metric: EstimateMetric): { people: Person[]; total: number } => {
    const columns = getColumnNames().map((n) => n.trim());
    const byId = new Map<string, Person>();
    let total = 0;
    for (const card of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
      const column = columns[getCardColumnIndex(card)];
      if (column !== undefined && options.excludeColumns.has(column.toLowerCase())) continue;
      const time = parseTaskTime(card.querySelector('.task-time')?.textContent ?? '');
      const members = membersOf(card, photos);
      const owners = members.length ? members : [UNASSIGNED];
      const share = options.split ? 1 / owners.length : 1;
      const value = time
        ? metric === 'remaining'
          ? Math.max(0, time.estimate - time.spent)
          : metric === 'spent'
            ? time.spent
            : time.estimate
        : 0;
      for (const id of owners) {
        let person = byId.get(id);
        if (!person) {
          person = { id, estimate: 0, spent: 0, remaining: 0, tasks: 0, unestimated: 0, byColumn: new Map() };
          byId.set(id, person);
        }
        person.tasks++;
        if (!time) {
          person.unestimated++;
          continue;
        }
        person.estimate += time.estimate * share;
        person.spent += time.spent * share;
        person.remaining += Math.max(0, time.estimate - time.spent) * share;
        if (column !== undefined && value) {
          person.byColumn.set(column, (person.byColumn.get(column) ?? 0) + value * share);
        }
      }
      total += value;
    }
    const people = [...byId.values()].filter(
      (p) => metricOf(p, metric) > 0 || p.id !== UNASSIGNED,
    );
    return { people, total };
  };

  const nameOf = (id: string): string =>
    id === UNASSIGNED
      ? 'Sin asignar'
      : (getBoardData()?.users.get(id)?.fullName.trim() || id);

  const sortPeople = (people: Person[], metric: EstimateMetric): Person[] => {
    const sort = setting('sort');
    const byHours = (a: Person, b: Person) => metricOf(b, metric) - metricOf(a, metric);
    const byName = (a: Person, b: Person) =>
      Number(a.id === UNASSIGNED) - Number(b.id === UNASSIGNED) ||
      nameOf(a.id).localeCompare(nameOf(b.id), 'es');
    return [...people].sort((a, b) => {
      if (sort === 'me' && me) {
        const mine = Number(b.id === me) - Number(a.id === me);
        if (mine) return mine;
      }
      return (sort === 'name' ? byName(a, b) : byHours(a, b) || byName(a, b));
    });
  };

  const visiblePeople = (people: Person[]): Person[] => {
    const view = setting('view');
    let list = people;
    if (view === 'me' && me) list = list.filter((p) => p.id === me);
    if (view === 'chosen') {
      const chosen = new Set(prefs.chosen ?? []);
      if (me && !prefs.chosen) chosen.add(me);
      list = list.filter((p) => chosen.has(p.id));
    }
    if (setting('hideUnassigned')) list = list.filter((p) => p.id !== UNASSIGNED);
    return list;
  };

  const tooltip = (p: Person, name: string, metric: EstimateMetric): string => {
    const lines = [
      name,
      `${hoursText(p.estimate)} estimadas en ${p.tasks - p.unestimated} de ${p.tasks} tareas`,
      `${hoursText(p.spent)} registradas · quedan ${hoursText(p.remaining)}`,
    ];
    if (p.unestimated) lines.push(`${p.unestimated} sin estimar`);
    if (options.capacity > 0) {
      const pct = Math.round((metricOf(p, metric) / (options.capacity * 3600)) * 100);
      lines.push(`${pct} % de la capacidad (${options.capacity}h)`);
    }
    if (p.byColumn.size > 1) {
      lines.push('', `${METRIC_LABEL[metric]} por columna:`);
      const order = getColumnNames().map((n) => n.trim());
      const columns = [...p.byColumn].sort(
        ([a], [b]) => order.indexOf(a) - order.indexOf(b),
      );
      for (const [column, seconds] of columns) lines.push(`  ${column}: ${hoursText(seconds)}`);
    }
    if (options.split) lines.push('', 'Las tareas compartidas se reparten entre sus miembros.');
    if (options.clickFilter) {
      lines.push('', filter === p.id ? 'Clic: dejar de resaltar' : 'Clic: resaltar sus tarjetas');
    }
    return lines.join('\n');
  };

  const chip = (p: Person, metric: EstimateMetric): HTMLElement => {
    const name = nameOf(p.id);
    const value = metricOf(p, metric);
    const el = document.createElement(options.clickFilter ? 'button' : 'span');
    el.className = 'okt-est__chip';
    el.dataset.person = p.id;
    if (p.id && p.id === me) el.classList.add('okt-est__chip--me');
    if (p.id === UNASSIGNED) el.classList.add('okt-est__chip--none');
    if (filter === p.id) el.classList.add('okt-est__chip--active');
    if (options.capacity > 0) {
      const ratio = value / (options.capacity * 3600);
      el.style.setProperty('--okt-est-load', `${Math.min(100, ratio * 100).toFixed(1)}%`);
      el.classList.add('okt-est__chip--capacity');
      if (ratio > 1) el.classList.add('okt-est__chip--over');
    }
    el.title = tooltip(p, name, metric);
    if (el instanceof HTMLButtonElement) {
      el.type = 'button';
      el.setAttribute('aria-pressed', String(filter === p.id));
    }

    const avatar = document.createElement('span');
    avatar.className = 'okt-est__avatar';
    const photo = photos.get(p.id);
    if (photo) avatar.classList.add(photo);
    else avatar.textContent = p.id === UNASSIGNED ? '?' : initials(name);

    const label = document.createElement('span');
    label.className = 'okt-est__name';
    label.textContent = p.id === UNASSIGNED ? name : (name.split(/\s+/)[0] ?? name);

    const hours = document.createElement('span');
    hours.className = 'okt-est__hours';
    hours.textContent = hoursText(value);

    el.append(avatar, label, hours);
    return el;
  };

  const iconButton = (action: string, icon: string, title: string): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'okt-est__btn';
    btn.dataset.action = action;
    btn.innerHTML = icon;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    return btn;
  };

  // ── Highlight a person's cards ───────────────────────────────────────────

  const applyFilter = (): void => {
    root.toggleAttribute(FILTER_ATTR, filter !== null);
    for (const card of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
      let on = false;
      if (filter !== null) {
        const members = membersOf(card, photos);
        on = filter === UNASSIGNED ? members.length === 0 : members.includes(filter);
      }
      if (card.hasAttribute(HIGHLIGHT_ATTR) !== on) card.toggleAttribute(HIGHLIGHT_ATTR, on);
    }
  };

  const setFilter = (id: string | null): void => {
    filter = filter === id ? null : id;
    applyFilter();
    render(true);
  };

  // ── Menu ─────────────────────────────────────────────────────────────────

  const closeMenu = (): void => {
    menu?.remove();
    menu = null;
    document.querySelector('.okt-est__btn[data-action="menu"]')?.setAttribute('aria-expanded', 'false');
  };

  const radioGroup = <T extends string>(
    title: string,
    name: string,
    current: T,
    choices: Array<[T, string]>,
    onPick: (value: T) => void,
  ): HTMLElement => {
    const group = document.createElement('fieldset');
    group.className = 'okt-est-menu__group';
    const legend = document.createElement('legend');
    legend.textContent = title;
    group.append(legend);
    for (const [value, label] of choices) {
      const row = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `okt-est-${name}`;
      input.checked = value === current;
      input.addEventListener('change', () => onPick(value));
      row.append(input, document.createTextNode(label));
      group.append(row);
    }
    return group;
  };

  const checkbox = (label: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement => {
    const row = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    row.append(input, document.createTextNode(label));
    return row;
  };

  const buildMenu = (): HTMLElement => {
    const panel = document.createElement('div');
    panel.className = 'okt-est-menu';
    panel.setAttribute('data-okt', 'estimate-summary');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Opciones de Horas por persona');

    const view = setting('view');
    panel.append(
      radioGroup('Mostrar', 'view', view, [
        ['all', 'Todos'],
        ['me', 'Solo yo'],
        ['chosen', 'Personas elegidas'],
      ], (value) => updatePrefs({ view: value })),
    );

    if (view === 'chosen') {
      const list = document.createElement('div');
      list.className = 'okt-est-menu__people';
      const chosen = new Set(prefs.chosen ?? (me ? [me] : []));
      for (const p of sortPeople(allPeople, setting('metric'))) {
        list.append(
          checkbox(p.id === me ? `${nameOf(p.id)} (yo)` : nameOf(p.id), chosen.has(p.id), (on) => {
            if (on) chosen.add(p.id);
            else chosen.delete(p.id);
            updatePrefs({ chosen: [...chosen] });
          }),
        );
      }
      panel.append(list);
    }

    panel.append(
      radioGroup('Sumar', 'metric', setting('metric'), [
        ['estimate', 'Horas estimadas'],
        ['remaining', 'Horas pendientes'],
        ['spent', 'Horas registradas'],
      ], (value) => updatePrefs({ metric: value })),
      radioGroup('Ordenar', 'sort', setting('sort'), [
        ['hours', 'Por horas'],
        ['name', 'Por nombre'],
        ['me', 'Yo primero'],
      ], (value) => updatePrefs({ sort: value })),
    );

    const toggles = document.createElement('div');
    toggles.className = 'okt-est-menu__group';
    toggles.append(
      checkbox('Mostrar nombres', setting('names'), (on) => updatePrefs({ names: on })),
      checkbox('Ocultar «Sin asignar»', setting('hideUnassigned'), (on) =>
        updatePrefs({ hideUnassigned: on }),
      ),
    );
    panel.append(toggles);

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'okt-est-menu__reset';
    reset.textContent = 'Volver a la configuración de Opciones';
    reset.disabled = !Object.keys(prefs).length;
    reset.addEventListener('click', () => {
      prefs = {};
      writePrefs(prefs);
      render(true);
    });
    panel.append(reset);
    return panel;
  };

  const placeMenu = (anchor: HTMLElement): void => {
    if (!menu) return;
    const rect = anchor.getBoundingClientRect();
    const width = menu.offsetWidth || 260;
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)))}px`;
  };

  const openMenu = (anchor: HTMLElement): void => {
    closeMenu();
    menu = buildMenu();
    document.body.append(menu);
    placeMenu(anchor);
    anchor.setAttribute('aria-expanded', 'true');
  };

  /** Re-build the open menu in place (after a choice). */
  const refreshMenu = (): void => {
    if (!menu) return;
    const anchor = document.querySelector<HTMLElement>('.okt-est__btn[data-action="menu"]');
    const focused = (document.activeElement as HTMLElement | null)?.closest('label')?.textContent;
    const next = buildMenu();
    // Same place as before: the bar re-centers when its chips change, and a
    // menu jumping under the pointer would make the next click miss.
    next.style.top = menu.style.top;
    next.style.left = menu.style.left;
    menu.replaceWith(next);
    menu = next;
    if (anchor) anchor.setAttribute('aria-expanded', 'true');
    if (focused) {
      [...next.querySelectorAll('label')]
        .find((l) => l.textContent === focused)
        ?.querySelector('input')
        ?.focus();
    }
  };

  // ── Bar ──────────────────────────────────────────────────────────────────

  const render = (force = false): void => {
    const header = document.querySelector<HTMLElement>(HEADER_SELECTOR);
    if (!header) return;
    const metric = setting('metric');
    const { people, total } = compute(metric);
    allPeople = people;
    const collapsed = setting('collapsed');
    const key = JSON.stringify([
      people.map((p) => [p.id, p.estimate, p.spent, p.tasks, [...p.byColumn]]),
      total,
      [...photos.entries()],
      prefs,
      filter,
    ]);
    let bar = header.querySelector<HTMLElement>(`:scope > .${BAR_CLASS}`);
    if (filter !== null) applyFilter();
    if (bar && key === lastKey && !force) return;
    lastKey = key;

    if (!bar) {
      bar = document.createElement('div');
      bar.className = BAR_CLASS;
      bar.setAttribute('data-okt', 'estimate-summary');
      bar.addEventListener('scroll', () => updateFade(bar!), { passive: true });
      bar.addEventListener('click', onBarClick);
      const actions = header.querySelector(':scope > .boardHeader-actions');
      header.insertBefore(bar, actions);
    }
    bar.classList.toggle('okt-est--names', setting('names'));
    bar.classList.toggle('okt-est--collapsed', collapsed);
    bar.classList.toggle('okt-est--filtering', filter !== null);

    const fold = iconButton(
      'fold',
      collapsed ? ICON_UNFOLD : ICON_FOLD,
      collapsed ? 'Desplegar las horas por persona' : 'Plegar las horas por persona',
    );
    fold.setAttribute('aria-expanded', String(!collapsed));

    const sum = document.createElement('span');
    sum.className = 'okt-est__total';
    sum.textContent = `Σ ${hoursText(total)}`;
    sum.title = TOTAL_TITLE[metric];

    const sorted = sortPeople(visiblePeople(people), metric);
    let chips: HTMLElement[];
    if (collapsed) {
      const mine = sorted.filter((p) => p.id === me || p.id === filter);
      chips = mine.map((p) => chip(p, metric));
      const hidden = sorted.length - mine.length;
      if (hidden > 0) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'okt-est__more';
        more.dataset.action = 'fold';
        more.textContent = `+${hidden}`;
        more.title = `${hidden} personas más: clic para desplegar`;
        chips.push(more);
      }
    } else {
      chips = sorted.map((p) => chip(p, metric));
      if (!chips.length) {
        const empty = document.createElement('span');
        empty.className = 'okt-est__empty';
        empty.textContent = setting('view') === 'chosen' ? 'Elige personas en el menú' : 'Sin horas';
        chips.push(empty);
      }
    }

    const menuBtn = iconButton('menu', ICON_MENU, 'Opciones: quién se muestra, qué se suma y orden');
    menuBtn.setAttribute('aria-haspopup', 'dialog');
    menuBtn.setAttribute('aria-expanded', String(Boolean(menu)));

    const focusedAction = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(
      `.${BAR_CLASS} [data-action], .${BAR_CLASS} [data-person]`,
    );
    const focusKey = focusedAction?.dataset.action ?? (focusedAction ? `p:${focusedAction.dataset.person}` : null);

    bar.replaceChildren(fold, menuBtn, sum, ...chips);
    updateFade(bar);
    refreshMenu();

    // Keep the keyboard focus on the same control after a re-render.
    if (focusKey) {
      const target = focusKey.startsWith('p:')
        ? bar.querySelector<HTMLElement>(`[data-person="${CSS.escape(focusKey.slice(2))}"]`)
        : bar.querySelector<HTMLElement>(`[data-action="${focusKey}"]`);
      target?.focus();
    }
  };

  function onBarClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'fold') {
      e.stopPropagation();
      updatePrefs({ collapsed: !setting('collapsed') });
      return;
    }
    if (action === 'menu') {
      e.stopPropagation();
      if (menu) closeMenu();
      else openMenu(target.closest<HTMLElement>('[data-action]')!);
      return;
    }
    const person = target.closest<HTMLElement>('.okt-est__chip')?.dataset.person;
    if (person !== undefined && options.clickFilter) {
      e.stopPropagation();
      setFilter(person);
    }
  }

  const updateFade = (bar: HTMLElement): void => {
    const max = bar.scrollWidth - bar.clientWidth;
    const start = bar.scrollLeft > 1;
    const end = max > 1 && bar.scrollLeft < max - 1;
    const fade = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    if ((bar.dataset.oktFade ?? '') === fade) return;
    if (fade) bar.dataset.oktFade = fade;
    else delete bar.dataset.oktFade;
  };

  const onResize = (): void => {
    const bar = document.querySelector<HTMLElement>(`.${BAR_CLASS}`);
    if (bar) updateFade(bar);
    const anchor = document.querySelector<HTMLElement>('.okt-est__btn[data-action="menu"]');
    if (menu && anchor) placeMenu(anchor);
  };

  const onDocClick = (e: MouseEvent): void => {
    if (!menu) return;
    const target = e.target as Node;
    if (menu.contains(target)) return;
    if ((target as HTMLElement).closest?.('.okt-est__btn[data-action="menu"]')) return;
    closeMenu();
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (menu) {
      closeMenu();
      document.querySelector<HTMLElement>('.okt-est__btn[data-action="menu"]')?.focus();
    } else if (filter !== null && !document.querySelector('.taskDetails-wrapper')) {
      setFilter(null);
    }
  };

  const onStorage = (e: StorageEvent): void => {
    if (e.key !== PREFS_KEY) return;
    prefs = readPrefs();
    render(true);
  };

  const unwatchCards = watchElements(CARD_SELECTOR, () => render());
  const unwatchHeader = watchElements(HEADER_SELECTOR, () => render());
  // Deleted cards trigger no card mutation: re-check now and then (cheap,
  // and the bar is only rewritten when a sum changes).
  const poll = window.setInterval(() => render(), 5000);
  window.addEventListener('resize', onResize);
  window.addEventListener('storage', onStorage);
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onKey);

  return () => {
    window.clearInterval(poll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey);
    unwatchCards();
    unwatchHeader();
    closeMenu();
    filter = null;
    root.removeAttribute(FILTER_ATTR);
    document.querySelectorAll(`[${HIGHLIGHT_ATTR}]`).forEach((el) => el.removeAttribute(HIGHLIGHT_ATTR));
    removeStyle();
    document.querySelectorAll(`.${BAR_CLASS}`).forEach((el) => el.remove());
  };
}
