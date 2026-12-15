import {
  getBoardData,
  getCardColumnIndex,
  getColumnNames,
  getCurrentUserId,
} from '@/src/inject/boardData';
import { dayKey, doneGroupDay, lastWorkdayStart, startOfDay } from '@/src/inject/cardDates';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { initials, membersOf } from '../estimate-summary/estimateSummary';
import css from './dailyMode.css?inline';

/**
 * Modo daily: walks the team one person at a time. Their cards stand out on
 * the board, a panel lists what they finished or moved since the last working
 * day and what they have in progress, and a turn timer warns when their time
 * is up. Starts from a header button (or Alt+Shift+D).
 */

export type DailyOptions = {
  turnSeconds: number;
  autoNext: boolean;
  sound: boolean;
  /** `cards`: people with tasks on the board (outside Done); `all`: every board user. */
  people: 'cards' | 'all';
  order: 'random' | 'name' | 'custom';
  /** Normalized names, for `custom`. */
  customOrder: string[];
  me: 'order' | 'first' | 'last';
  /** Normalized names left out. */
  exclude: string[];
  /** Normalized swimlane name fragments; empty = every swimlane. */
  swimlanes: string[];
  /** Squads to pick from before starting (empty = no picker). */
  squads: Squad[];
  /** Lowercase column names. */
  doneColumns: Set<string>;
  hideColumns: Set<string>;
  dim: boolean;
  scroll: boolean;
};

type Phase = 'ready' | 'running' | 'summary';

/** A team with its own daily: its swimlanes and, optionally, its people. */
export type Squad = {
  name: string;
  /** Normalized swimlane name fragments. */
  swimlanes: string[];
  /** Normalized names; when set, the participants are exactly these. */
  people: string[];
};

type State = {
  phase: Phase;
  path: string;
  day: string;
  /** Squad name, or null for the whole board. */
  squad: string | null;
  order: string[];
  absent: string[];
  current: string | null;
  /** ms each person has talked (finished stretches). */
  spent: Record<string, number>;
  running: boolean;
  /** When the current stretch started (running only). */
  since: number | null;
  startedAt: number | null;
  endedAt: number | null;
  /** People whose end-of-turn warning already went off. */
  alerted: string[];
};

type CardInfo = {
  id: string;
  name: string;
  column: string;
  columnKey: string;
  swimlane: string;
  members: string[];
  /** `1h 5m / 4h` chip text. */
  time: string;
  done: boolean;
  doneDay: string | null;
  el: HTMLElement;
};

type Recent = { card: CardInfo; kind: 'done' | 'moved' | 'new' };

const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const BUTTON_CLASS = 'okt-daily-toggle';
const ROOT_ATTR = 'data-okt-daily';
const HL_ATTR = 'data-okt-daily-hl';
const SESSION_KEY = 'okt-daily-state';
const PREFS_KEY = 'okt-daily-prefs';
/** A daily left open longer than this is not restored after a reload. */
const RESTORE_MS = 4 * 3600_000;
const TICK_MS = 250;
/** Lists and highlights are refreshed at most this often. */
const REFRESH_MS = 2000;

const svg = (body: string, size = 18) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_TEAM = svg(
  '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
);
const ICON_PREV = svg('<path d="m15 18-6-6 6-6"/>', 16);
const ICON_NEXT = svg('<path d="m9 18 6-6-6-6"/>', 16);
const ICON_PAUSE = svg('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>', 16);
const ICON_PLAY = svg('<path d="m7 4 13 8-13 8z"/>', 16);
const ICON_CLOSE = svg('<path d="M18 6 6 18M6 6l12 12"/>', 16);
const ICON_FOLD = svg('<path d="m18 15-6-6-6 6"/>', 16);
const ICON_UNFOLD = svg('<path d="m6 9 6 6 6-6"/>', 16);
const ICON_SHUFFLE = svg(
  '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
  16,
);

/** Lowercase, no accents, single spaces. */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Comma-separated names typed in Options → normalized list. */
export function parseNameList(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return value.split(',').map(normalizeName).filter(Boolean);
}

/**
 * Squads typed in Options, one per line: `Name | swimlanes | people`. The
 * swimlanes (comma list, part of the name) default to the squad's name; the
 * people (comma list) are optional. Blank lines and `#` comments are skipped.
 */
export function parseSquads(value: unknown): Squad[] {
  if (typeof value !== 'string') return [];
  const out: Squad[] = [];
  for (const line of value.split('\n')) {
    const text = line.trim();
    if (!text || text.startsWith('#')) continue;
    const [name = '', lanes = '', people = ''] = text.split('|').map((part) => part.trim());
    if (!name || out.some((s) => normalizeName(s.name) === normalizeName(name))) continue;
    const swimlanes = parseNameList(lanes);
    out.push({
      name: name.slice(0, 60),
      swimlanes: swimlanes.length ? swimlanes : [normalizeName(name)],
      people: parseNameList(people),
    });
  }
  return out;
}

/** `Ana` matches `Ana García`; `garcia` matches it too; `ana garcia` exactly. */
export function nameMatches(fullName: string, token: string): boolean {
  const name = normalizeName(fullName);
  return name === token || name.startsWith(`${token} `) || name.split(' ').includes(token);
}

/** ms → `2:05` / `-0:15`. */
function clock(ms: number): string {
  const sign = ms < 0 ? '-' : '';
  const total = Math.floor(Math.abs(ms) / 1000);
  return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function isEditable(target: EventTarget | null): boolean {
  return Boolean(
    (target as HTMLElement | null)?.closest?.(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
    ),
  );
}

type Prefs = { folded?: boolean; left?: number; top?: number; squad?: string | null };

function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Prefs) : {};
  } catch {
    return {};
  }
}

function writePrefs(patch: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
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

function button(className: string, label: string, html: string, onClick: () => void): HTMLButtonElement {
  const btn = el('button', className);
  btn.type = 'button';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = html;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

export function mountDailyMode(options: DailyOptions): () => void {
  const removeStyle = mountStyle('daily-mode-style', css);
  const root = document.documentElement;
  const me = getCurrentUserId();
  const photos = new Map<string, string>();
  const turnMs = options.turnSeconds * 1000;

  let state: State | null = null;
  let panel: HTMLElement | null = null;
  let audio: AudioContext | null = null;
  let tick: number | null = null;
  let lastRefresh = 0;
  let listKey = '';
  /** Live parts of the running panel, updated every tick. */
  let refs: {
    turn: HTMLElement;
    bar: HTMLElement;
    person: HTMLElement;
    total: HTMLElement;
    details: HTMLElement;
  } | null = null;

  // ── Board data ──────────────────────────────────────────────────────────

  const nameOf = (id: string): string =>
    getBoardData()?.users.get(id)?.fullName.trim() || 'Sin nombre';

  const byName = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), 'es');

  const hasSwimlanes = () => Boolean(document.querySelector('.board-swimlane-name'));

  const squadOf = (name: string | null | undefined): Squad | null =>
    options.squads.find((s) => s.name === name) ?? null;

  const inScope = (card: CardInfo, squad: Squad | null): boolean => {
    const lanes = squad ? squad.swimlanes : options.swimlanes;
    return (
      !lanes.length || !hasSwimlanes() || lanes.some((s) => normalizeName(card.swimlane).includes(s))
    );
  };

  const collectCards = (now: Date): CardInfo[] => {
    const columns = getColumnNames();
    const seen = new Set<string>();
    const out: CardInfo[] = [];
    for (const card of document.querySelectorAll<HTMLElement>('.task[data-taskid]')) {
      const id = card.dataset.taskid ?? '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const column = columns[getCardColumnIndex(card)] ?? '';
      const columnKey = column.trim().toLowerCase();
      const done = options.doneColumns.has(columnKey);
      out.push({
        id,
        name: (card.querySelector('.task-name')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        column,
        columnKey,
        swimlane:
          card.closest('tr.board-swimlane')?.querySelector('.board-swimlane-name')?.textContent?.trim() ?? '',
        members: membersOf(card, photos),
        time: (card.querySelector('.task-time')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        done,
        doneDay: done ? doneGroupDay(card, now) : null,
        el: card,
      });
    }
    return out;
  };

  const candidates = (cards: CardInfo[], squad: Squad | null): string[] => {
    const ids = new Set<string>();
    if (squad?.people.length) {
      for (const id of getBoardData()?.users.keys() ?? []) {
        if (squad.people.some((t) => nameMatches(nameOf(id), t))) ids.add(id);
      }
    } else if (options.people === 'all' && !squad) {
      for (const id of getBoardData()?.users.keys() ?? []) ids.add(id);
    } else {
      for (const card of cards) {
        if (!card.done && inScope(card, squad)) card.members.forEach((m) => ids.add(m));
      }
    }
    return [...ids].filter((id) => !options.exclude.some((t) => nameMatches(nameOf(id), t)));
  };

  const orderPeople = (ids: string[]): string[] => {
    let list = [...ids].sort(byName);
    if (options.order === 'random') list = shuffle(list);
    else if (options.order === 'custom') {
      const rank = (id: string) => {
        const i = options.customOrder.findIndex((t) => nameMatches(nameOf(id), t));
        return i === -1 ? Number.POSITIVE_INFINITY : i;
      };
      list.sort((a, b) => rank(a) - rank(b) || byName(a, b));
    }
    if (me && list.includes(me) && options.me !== 'order') {
      list = list.filter((id) => id !== me);
      if (options.me === 'first') list.unshift(me);
      else list.push(me);
    }
    return list;
  };

  /** What a person finished or moved since the last working day, and what they have now. */
  const personData = (id: string, cards: CardInfo[], now: Date) => {
    const data = getBoardData();
    const columnName = new Map(data?.columns.map((c) => [c.id, c.name.trim()]) ?? []);
    const from = lastWorkdayStart(now);
    const days = new Set<string>();
    for (const d = new Date(from); d.getTime() <= now.getTime(); d.setDate(d.getDate() + 1)) {
      days.add(dayKey(d));
    }

    const recent: Recent[] = [];
    const current = new Map<string, CardInfo[]>();
    for (const card of cards) {
      if (!card.members.includes(id)) continue;
      if (card.done) {
        if (card.doneDay && days.has(card.doneDay)) recent.push({ card, kind: 'done' });
        continue;
      }
      const snap = data?.tasks.get(card.id);
      // Moved after the page loaded: its live column is not the snapshot's.
      const movedLive = Boolean(snap && columnName.get(snap.columnId) !== card.column.trim());
      const addedAt = snap?.columnAddedAt ?? null;
      if (!snap) recent.push({ card, kind: 'new' });
      else if (movedLive || (addedAt !== null && addedAt >= from)) {
        const created = snap.createdAt;
        const isNew =
          !movedLive && created !== null && created >= from && addedAt !== null && addedAt - created < 60_000;
        recent.push({ card, kind: isNew ? 'new' : 'moved' });
      }
      if (options.hideColumns.has(card.columnKey)) continue;
      if (!current.has(card.column)) current.set(card.column, []);
      current.get(card.column)!.push(card);
    }
    const columns = getColumnNames();
    const groups = columns
      .filter((c, i) => columns.indexOf(c) === i && current.has(c))
      .map((column) => ({ column, cards: current.get(column)! }));
    const order = { done: 0, moved: 1, new: 2 };
    recent.sort((a, b) => order[a.kind] - order[b.kind]);
    return { recent, groups, from };
  };

  const sinceLabel = (from: number, now: Date): string => {
    const yesterday = startOfDay(now) - from <= 86_400_000 + 3600_000;
    if (yesterday) return 'Desde ayer';
    return `Desde el ${new Date(from).toLocaleDateString('es-ES', { weekday: 'long' })}`;
  };

  // ── State ───────────────────────────────────────────────────────────────

  const active = (): string[] => (state ? state.order.filter((id) => !state!.absent.includes(id)) : []);

  const spentOf = (id: string, now = Date.now()): number => {
    if (!state) return 0;
    const base = state.spent[id] ?? 0;
    if (state.running && state.current === id && state.since !== null) return base + now - state.since;
    return base;
  };

  const save = (): void => {
    try {
      if (state && state.phase !== 'ready') sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Not restored after a reload.
    }
  };

  /** Adds the current stretch to the current person's time. */
  const commit = (now: number): void => {
    if (!state?.running || state.since === null || !state.current) return;
    state.spent[state.current] = (state.spent[state.current] ?? 0) + now - state.since;
    state.since = now;
  };

  const ensureAudio = (): void => {
    if (!options.sound) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume();
    } catch {
      audio = null;
    }
  };

  const beep = (): void => {
    if (!options.sound || !audio) return;
    try {
      const t = audio.currentTime;
      [880, 660].forEach((freq, i) => {
        const osc = audio!.createOscillator();
        const gain = audio!.createGain();
        const at = t + i * 0.2;
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
        osc.connect(gain).connect(audio!.destination);
        osc.start(at);
        osc.stop(at + 0.2);
      });
    } catch {
      // No sound.
    }
  };

  // ── Board highlight ─────────────────────────────────────────────────────

  const clearHighlight = (): void => {
    root.removeAttribute(ROOT_ATTR);
    document.querySelectorAll(`[${HL_ATTR}]`).forEach((c) => c.removeAttribute(HL_ATTR));
  };

  const highlight = (cards: CardInfo[]): HTMLElement[] => {
    const id = state?.phase === 'running' ? state.current : null;
    if (!id) {
      clearHighlight();
      return [];
    }
    const mode = options.dim ? 'dim' : 'ring';
    if (root.getAttribute(ROOT_ATTR) !== mode) root.setAttribute(ROOT_ATTR, mode);
    const mine: HTMLElement[] = [];
    for (const card of cards) {
      const on = card.members.includes(id);
      if (on !== card.el.hasAttribute(HL_ATTR)) card.el.toggleAttribute(HL_ATTR, on);
      if (on) mine.push(card.el);
    }
    return mine;
  };

  const scrollToCards = (cards: HTMLElement[]): void => {
    if (!options.scroll) return;
    const visible = cards.filter((c) => c.getClientRects().length && !c.closest('.swimlane-collapsed'));
    const first = visible
      .map((c) => ({ c, box: c.getBoundingClientRect() }))
      .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)[0];
    first?.c.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  };

  // ── Actions ─────────────────────────────────────────────────────────────

  const go = (id: string, scroll = true): void => {
    if (!state) return;
    const now = Date.now();
    commit(now);
    state.current = id;
    state.absent = state.absent.filter((a) => a !== id);
    state.since = state.running ? now : null;
    save();
    render();
    if (scroll) scrollToCards([...document.querySelectorAll<HTMLElement>(`.task[${HL_ATTR}]`)]);
  };

  const next = (): void => {
    if (!state || state.phase !== 'running') return;
    const list = active();
    const i = state.current ? list.indexOf(state.current) : -1;
    if (i >= list.length - 1) finish();
    else go(list[i + 1]!);
  };

  const prev = (): void => {
    if (!state || state.phase !== 'running') return;
    const list = active();
    const i = state.current ? list.indexOf(state.current) : -1;
    if (i > 0) go(list[i - 1]!);
  };

  const togglePause = (): void => {
    if (!state || state.phase !== 'running') return;
    const now = Date.now();
    commit(now);
    state.running = !state.running;
    state.since = state.running ? now : null;
    if (state.running) ensureAudio();
    save();
    render();
  };

  const start = (): void => {
    if (!state) return;
    const list = active();
    if (!list.length) return;
    ensureAudio();
    const now = Date.now();
    state.phase = 'running';
    state.startedAt = now;
    state.running = true;
    state.since = now;
    state.spent = {};
    state.alerted = [];
    state.current = null;
    go(list[0]!);
    startTick();
  };

  const finish = (): void => {
    if (!state) return;
    const now = Date.now();
    commit(now);
    state.phase = 'summary';
    state.running = false;
    state.since = null;
    state.endedAt = now;
    stopTick();
    clearHighlight();
    save();
    render();
  };

  const newState = (): State => {
    const cards = collectCards(new Date());
    const remembered = readPrefs().squad;
    const squad =
      remembered === null && options.squads.length
        ? null
        : (squadOf(remembered) ?? options.squads[0] ?? null);
    return {
      phase: 'ready',
      path: location.pathname,
      day: dayKey(new Date()),
      squad: squad?.name ?? null,
      order: orderPeople(candidates(cards, squad)),
      absent: [],
      current: null,
      spent: {},
      running: false,
      since: null,
      startedAt: null,
      endedAt: null,
      alerted: [],
    };
  };

  const open = (): void => {
    if (panel) return;
    state ??= newState();
    // Fills the avatar photos (also after a restore).
    collectCards(new Date());
    panel = el('div', 'okt-daily');
    panel.setAttribute('data-okt', 'daily-mode');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Modo daily');
    if (readPrefs().folded) panel.classList.add('okt-daily--folded');
    document.body.append(panel);
    render();
    place();
    if (state.phase === 'running') {
      highlight(collectCards(new Date()));
      startTick();
    }
    syncButton();
  };

  const isHidden = () => Boolean(panel?.classList.contains('okt-daily--hidden'));

  /** Hides the panel of a running daily: its turn timer and highlight go on. */
  const hide = (): void => {
    panel?.classList.add('okt-daily--hidden');
    syncButton();
  };

  const show = (): void => {
    panel?.classList.remove('okt-daily--hidden');
    place();
    syncButton();
  };

  const close = (): void => {
    stopTick();
    clearHighlight();
    panel?.remove();
    panel = null;
    refs = null;
    state = null;
    save();
    syncButton();
  };

  const syncButton = (): void => {
    const visible = Boolean(panel) && !isHidden();
    const live = state?.phase === 'running' && !visible;
    for (const btn of document.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`)) {
      btn.setAttribute('aria-pressed', String(visible));
      btn.classList.toggle('okt-daily-toggle--live', live);
      btn.title = live
        ? 'Volver a la daily en curso (Alt+Mayús+D)'
        : 'Modo daily: turnos por persona (Alt+Mayús+D)';
    }
  };

  // ── Panel ───────────────────────────────────────────────────────────────

  const avatar = (id: string, size: 'sm' | 'lg' = 'sm'): HTMLElement => {
    const node = el('span', `okt-daily__avatar okt-daily__avatar--${size}`);
    const photo = photos.get(id);
    if (photo) node.classList.add(photo);
    else node.textContent = initials(nameOf(id));
    return node;
  };

  const head = (title: string, extra: Array<Node | string> = []): HTMLElement => {
    const box = el('div', 'okt-daily__head');
    const name = el('div', 'okt-daily__title', title);
    const tools = el('div', 'okt-daily__headTools');
    const folded = panel?.classList.contains('okt-daily--folded') ?? false;
    tools.append(
      button('okt-daily__icon', folded ? 'Mostrar el detalle' : 'Ocultar el detalle', folded ? ICON_UNFOLD : ICON_FOLD, () => {
        const on = !panel?.classList.contains('okt-daily--folded');
        panel?.classList.toggle('okt-daily--folded', on);
        writePrefs({ folded: on });
        render();
        place();
      }),
      button(
        'okt-daily__icon',
        state?.phase === 'running' ? 'Terminar la daily' : 'Cerrar',
        ICON_CLOSE,
        () => (state?.phase === 'running' ? finish() : close()),
      ),
    );
    box.append(name, ...extra, tools);
    enableDrag(box);
    return box;
  };

  const openTask = (id: string): void => {
    document.querySelector<HTMLElement>(`.task[data-taskid="${id}"] .task-name`)?.click();
  };

  const cardRow = (card: CardInfo, meta: string, mark?: string): HTMLElement => {
    const row = el('button', 'okt-daily__item');
    row.type = 'button';
    row.title = `Abrir «${card.name}»`;
    row.addEventListener('click', () => openTask(card.id));
    if (mark) row.append(el('span', 'okt-daily__mark', mark));
    row.append(el('span', 'okt-daily__name', card.name));
    if (meta) row.append(el('span', 'okt-daily__meta', meta));
    return row;
  };

  const section = (title: string, nodes: HTMLElement[], count?: number): HTMLElement => {
    const box = el('section', 'okt-daily__section');
    const label = el('div', 'okt-daily__sectionTitle', title);
    if (count !== undefined) label.append(el('span', 'okt-daily__count', String(count)));
    box.append(label, ...nodes);
    return box;
  };

  const renderDetails = (force = false): void => {
    if (!state || !refs || !state.current) return;
    const now = new Date();
    const cards = collectCards(now);
    highlight(cards);
    const data = personData(state.current, cards, now);
    const key = JSON.stringify([
      state.current,
      data.recent.map((r) => [r.card.id, r.kind, r.card.column, r.card.name]),
      data.groups.map((g) => [g.column, g.cards.map((c) => [c.id, c.name, c.time])]),
    ]);
    lastRefresh = Date.now();
    if (!force && key === listKey) return;
    listKey = key;

    const parts: HTMLElement[] = [];
    const marks = { done: '✓', moved: '→', new: '＋' };
    const recentRows = data.recent.map((r) =>
      cardRow(
        r.card,
        r.kind === 'done' ? 'terminada' : r.kind === 'new' ? `nueva en ${r.card.column}` : `a ${r.card.column}`,
        marks[r.kind],
      ),
    );
    if (!recentRows.length) recentRows.push(el('p', 'okt-daily__empty', 'Nada terminado ni movido.'));
    parts.push(section(sinceLabel(data.from, now), recentRows));
    for (const group of data.groups) {
      parts.push(section(group.column, group.cards.map((c) => cardRow(c, c.time)), group.cards.length));
    }
    if (!data.groups.length) {
      parts.push(section('Tareas', [el('p', 'okt-daily__empty', 'Sin tareas en el tablero.')]));
    }
    parts.push(peopleStrip());
    refs.details.replaceChildren(...parts);
  };

  const peopleStrip = (): HTMLElement => {
    const strip = el('div', 'okt-daily__people');
    if (!state) return strip;
    const now = Date.now();
    for (const id of state.order) {
      const absent = state.absent.includes(id);
      const chip = el('button', 'okt-daily__chip');
      chip.type = 'button';
      const time = spentOf(id, now);
      if (id === state.current) chip.classList.add('okt-daily__chip--current');
      else if (time > 0) chip.classList.add('okt-daily__chip--done');
      if (absent) chip.classList.add('okt-daily__chip--absent');
      chip.title = absent
        ? `${nameOf(id)} (no está) · clic: darle turno`
        : `${nameOf(id)}${time ? ` · ${clock(time)}` : ''} · clic: ir a su turno`;
      chip.append(avatar(id), el('span', 'okt-daily__chipName', nameOf(id).split(' ')[0] ?? ''));
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (id !== state?.current) go(id);
      });
      strip.append(chip);
    }
    return strip;
  };

  /** Squad chips (plus the whole board) in the ready phase. */
  const squadPicker = (): HTMLElement => {
    const s = state!;
    const box = el('div', 'okt-daily__squads');
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-label', 'Squad');
    const choices: Array<string | null> = [...options.squads.map((q) => q.name), null];
    for (const name of choices) {
      const chip = el('button', 'okt-daily__squad', name ?? 'Todo el tablero');
      chip.type = 'button';
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(s.squad === name));
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (s.squad === name) return;
        s.squad = name;
        writePrefs({ squad: name });
        s.order = orderPeople(candidates(collectCards(new Date()), squadOf(name)));
        s.absent = [];
        render();
        place();
      });
      box.append(chip);
    }
    return box;
  };

  const title = (): string => (state?.squad ? `Daily · ${state.squad}` : 'Daily');

  const renderReady = (): HTMLElement[] => {
    const s = state!;
    const list = active();
    const minutes = options.turnSeconds / 60;
    const info = el(
      'p',
      'okt-daily__info',
      `${list.length} ${list.length === 1 ? 'persona' : 'personas'} · turnos de ${String(minutes).replace('.', ',')} min · ${
        { random: 'orden aleatorio', name: 'orden alfabético', custom: 'orden fijo' }[options.order]
      }. Clic en alguien para marcar que no está.`,
    );
    const order = el('ol', 'okt-daily__order');
    let n = 0;
    for (const id of s.order) {
      const item = el('li', 'okt-daily__orderItem');
      const absent = s.absent.includes(id);
      if (absent) item.classList.add('okt-daily__orderItem--absent');
      const toggle = el('button', 'okt-daily__orderBtn');
      toggle.type = 'button';
      toggle.title = absent ? 'Vuelve a la daily' : 'No está hoy';
      toggle.append(
        el('span', 'okt-daily__num', absent ? '–' : String(++n)),
        avatar(id),
        el('span', 'okt-daily__name', nameOf(id)),
      );
      if (id === me) toggle.append(el('span', 'okt-daily__meta', 'yo'));
      if (absent) toggle.append(el('span', 'okt-daily__meta', 'no está'));
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        s.absent = absent ? s.absent.filter((a) => a !== id) : [...s.absent, id];
        render();
      });
      item.append(toggle);
      order.append(item);
    }

    const others = [...(getBoardData()?.users.keys() ?? [])]
      .filter((id) => !s.order.includes(id))
      .sort(byName);
    const actions = el('div', 'okt-daily__actions');
    actions.append(
      button('okt-daily__btn', 'Barajar el orden', `${ICON_SHUFFLE}<span>Barajar</span>`, () => {
        s.order = shuffle(s.order);
        render();
      }),
    );
    if (others.length) {
      const add = el('select', 'okt-daily__add');
      add.title = 'Añadir a alguien sin tareas en el tablero';
      add.append(new Option('Añadir…', ''));
      for (const id of others) add.append(new Option(nameOf(id), id));
      add.addEventListener('change', () => {
        if (add.value) s.order = [...s.order, add.value];
        render();
      });
      actions.append(add);
    }
    const startBtn = button('okt-daily__btn okt-daily__btn--primary', 'Empezar la daily', '<span>Empezar</span>', start);
    startBtn.disabled = !list.length;
    actions.append(startBtn);

    const nodes: HTMLElement[] = [head('Daily')];
    if (options.squads.length) nodes.push(squadPicker());
    nodes.push(info);
    if (!s.order.length) {
      nodes.push(
        el(
          'p',
          'okt-daily__empty',
          s.squad
            ? `Nadie del squad ${s.squad} tiene tareas en el tablero (revisa sus swimlanes en las opciones).`
            : 'No hay nadie con tareas en el tablero (revisa las swimlanes de las opciones).',
        ),
      );
    }
    nodes.push(order, actions);
    return nodes;
  };

  const renderRunning = (): HTMLElement[] => {
    const s = state!;
    const list = active();
    const index = s.current ? list.indexOf(s.current) : -1;
    const total = el('span', 'okt-daily__total');
    total.title = 'Duración de la daily';
    const progress = el('span', 'okt-daily__progress', `${index + 1}/${list.length}`);
    const nodes: HTMLElement[] = [head(title(), [progress, total])];

    const person = el('div', 'okt-daily__person');
    const id = s.current!;
    const who = el('div', 'okt-daily__who');
    who.append(el('div', 'okt-daily__personName', nameOf(id)));
    if (id === me) who.append(el('div', 'okt-daily__meta', 'tu turno'));
    const turn = el('div', 'okt-daily__turn');
    turn.setAttribute('aria-live', 'off');
    const barBox = el('div', 'okt-daily__bar');
    const bar = el('div', 'okt-daily__barFill');
    barBox.append(bar);
    person.append(avatar(id, 'lg'), who, turn, barBox);
    if (!s.running) person.classList.add('okt-daily__person--paused');

    const last = index >= list.length - 1;
    const controls = el('div', 'okt-daily__controls');
    const back = button('okt-daily__btn', 'Anterior (←)', ICON_PREV, prev);
    back.disabled = index <= 0;
    controls.append(
      back,
      button(
        'okt-daily__btn',
        s.running ? 'Pausar (P)' : 'Seguir (P)',
        `${s.running ? ICON_PAUSE : ICON_PLAY}<span>${s.running ? 'Pausa' : 'Seguir'}</span>`,
        togglePause,
      ),
      button(
        'okt-daily__btn okt-daily__btn--primary',
        last ? 'Terminar la daily (→)' : 'Siguiente (→)',
        last ? '<span>Terminar</span>' : `<span>Siguiente</span>${ICON_NEXT}`,
        next,
      ),
    );

    const details = el('div', 'okt-daily__details');
    nodes.push(person, controls, details);
    refs = { turn, bar, person, total, details };
    return nodes;
  };

  const summaryText = (): string => {
    const s = state!;
    const date = new Date(s.startedAt ?? Date.now()).toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    const lines = [`Daily${s.squad ? ` ${s.squad}` : ''} · ${date} · ${clock((s.endedAt ?? Date.now()) - (s.startedAt ?? Date.now()))}`];
    for (const id of s.order) {
      if (s.absent.includes(id)) continue;
      const time = spentOf(id);
      lines.push(`- ${nameOf(id)}: ${time >= 1000 ? clock(time) : 'sin turno'}`);
    }
    const absent = s.order.filter((id) => s.absent.includes(id)).map(nameOf);
    if (absent.length) lines.push(`No estaban: ${absent.join(', ')}`);
    return lines.join('\n');
  };

  const renderSummary = (): HTMLElement[] => {
    const s = state!;
    const total = (s.endedAt ?? Date.now()) - (s.startedAt ?? Date.now());
    const nodes: HTMLElement[] = [head(state?.squad ? `Daily terminada · ${state.squad}` : 'Daily terminada')];
    const info = el('p', 'okt-daily__info');
    info.append(el('strong', '', clock(total)), ' en total');
    const rows = el('div', 'okt-daily__summary');
    for (const id of s.order) {
      if (s.absent.includes(id)) continue;
      const time = spentOf(id);
      const row = el('div', 'okt-daily__summaryRow');
      const value = el('span', 'okt-daily__summaryTime', clock(time));
      if (time > turnMs) value.classList.add('okt-daily__summaryTime--over');
      if (time < 1000) {
        value.textContent = '—';
        value.title = 'Sin turno';
      }
      row.append(avatar(id), el('span', 'okt-daily__name', nameOf(id)), value);
      rows.append(row);
    }
    const absent = s.order.filter((id) => s.absent.includes(id));
    nodes.push(info, rows);
    if (absent.length) nodes.push(el('p', 'okt-daily__info', `No estaban: ${absent.map(nameOf).join(', ')}`));
    const actions = el('div', 'okt-daily__actions');
    const copy = button('okt-daily__btn', 'Copiar el resumen', '<span>Copiar resumen</span>', async () => {
      try {
        await navigator.clipboard.writeText(summaryText());
        copy.textContent = 'Copiado ✓';
      } catch {
        copy.textContent = 'No se pudo copiar';
      }
      window.setTimeout(() => (copy.innerHTML = '<span>Copiar resumen</span>'), 1800);
    });
    actions.append(copy, button('okt-daily__btn okt-daily__btn--primary', 'Cerrar', '<span>Cerrar</span>', close));
    nodes.push(actions);
    return nodes;
  };

  const render = (): void => {
    if (!panel || !state) return;
    refs = null;
    listKey = '';
    panel.dataset.phase = state.phase;
    const nodes =
      state.phase === 'ready' ? renderReady() : state.phase === 'running' ? renderRunning() : renderSummary();
    panel.replaceChildren(...nodes);
    if (state.phase === 'running') {
      renderDetails(true);
      update();
    }
  };

  /** Timer text, bar and total: every tick. */
  const update = (): void => {
    if (!state || !refs || !state.current) return;
    const now = Date.now();
    const used = spentOf(state.current, now);
    const left = turnMs - used;
    refs.turn.textContent = left >= 0 ? clock(left) : `+${clock(-left)}`;
    refs.turn.title = `Lleva ${clock(used)} de ${clock(turnMs)}`;
    refs.bar.style.width = `${Math.min(100, (used / turnMs) * 100)}%`;
    refs.person.classList.toggle('okt-daily__person--warn', left <= 15_000 && left > 0);
    refs.person.classList.toggle('okt-daily__person--over', left <= 0);
    refs.total.textContent = clock(now - (state.startedAt ?? now));
    if (left <= 0 && state.running && !state.alerted.includes(state.current)) {
      state.alerted.push(state.current);
      save();
      beep();
      refs.person.classList.remove('okt-daily__person--flash');
      void refs.person.offsetWidth;
      refs.person.classList.add('okt-daily__person--flash');
      if (options.autoNext) {
        next();
        return;
      }
    }
    if (now - lastRefresh > REFRESH_MS) renderDetails();
  };

  const startTick = (): void => {
    if (tick === null) tick = window.setInterval(update, TICK_MS);
  };

  const stopTick = (): void => {
    if (tick !== null) window.clearInterval(tick);
    tick = null;
  };

  // ── Position (draggable by the head) ────────────────────────────────────

  const place = (): void => {
    if (!panel) return;
    const prefs = readPrefs();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const left = prefs.left ?? window.innerWidth - width - 16;
    const top = prefs.top ?? 96;
    panel.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
    panel.style.top = `${Math.max(8, Math.min(top, window.innerHeight - Math.min(height, 120) - 8))}px`;
  };

  const enableDrag = (handle: HTMLElement): void => {
    handle.addEventListener('pointerdown', (e) => {
      if (!panel || e.button !== 0 || (e.target as HTMLElement).closest('button, select')) return;
      e.preventDefault();
      const box = panel.getBoundingClientRect();
      const dx = e.clientX - box.left;
      const dy = e.clientY - box.top;
      handle.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        if (!panel) return;
        panel.style.left = `${Math.max(8, Math.min(ev.clientX - dx, window.innerWidth - box.width - 8))}px`;
        panel.style.top = `${Math.max(8, Math.min(ev.clientY - dy, window.innerHeight - 60))}px`;
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        draggedAt = Date.now();
        if (panel) writePrefs({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top) });
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  };

  // ── Header button, keys, restore ────────────────────────────────────────

  const toggle = (): void => {
    if (!panel) open();
    else if (isHidden()) show();
    else if (state?.phase === 'running') hide();
    else close();
  };

  /** Drag end: the click that follows must not count as "outside". */
  let draggedAt = 0;

  const onDocClick = (e: MouseEvent): void => {
    if (!panel || isHidden() || Date.now() - draggedAt < 300) return;
    const target = e.target as Element | null;
    if (!target?.isConnected || panel.contains(target)) return;
    // The header button toggles on its own; an open task (opened from the
    // panel, say) and its menus do not count as outside.
    if (target.closest(`.${BUTTON_CLASS}, .taskDetails-wrapper, .popover, .dropdown-menu`)) return;
    if (state?.phase === 'running') hide();
    else close();
  };

  const addButton = (containers: HTMLElement[]): void => {
    for (const container of containers) {
      if (container.querySelector(`:scope > .${BUTTON_CLASS}`)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `boardHeader-shortcut okt-header-btn ${BUTTON_CLASS}`;
      btn.setAttribute('data-okt', 'daily-mode');
      btn.setAttribute('aria-pressed', String(Boolean(panel)));
      btn.title = 'Modo daily: turnos por persona (Alt+Mayús+D)';
      btn.innerHTML = ICON_TEAM;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggle();
      });
      container.appendChild(btn);
    }
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.code === 'KeyD' && e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey) {
      if (isEditable(e.target)) return;
      e.preventDefault();
      toggle();
      return;
    }
    if (!panel || isHidden() || !state || e.altKey || e.metaKey || e.ctrlKey || isEditable(e.target)) return;
    if (document.querySelector('.taskDetails-wrapper')) return;
    if (state.phase === 'running') {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'p' || e.key === 'P') togglePause();
      else if (e.key === 'Escape') hide();
      else return;
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  const restore = (): void => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as State | null;
      if (!saved || saved.path !== location.pathname || saved.day !== dayKey(new Date())) return;
      if (Date.now() - (saved.startedAt ?? 0) > RESTORE_MS) return;
      state = { ...saved, squad: saved.squad ?? null };
      open();
    } catch {
      // Nothing to restore.
    }
  };

  const unwatch = watchElements(HEADER_SELECTOR, addButton);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('click', onDocClick, true);
  window.addEventListener('resize', place);
  restore();

  return () => {
    unwatch();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('click', onDocClick, true);
    window.removeEventListener('resize', place);
    stopTick();
    clearHighlight();
    // Keep a running daily for the remount that follows an Options change.
    if (state?.phase !== 'ready') save();
    panel?.remove();
    panel = null;
    document.querySelectorAll(`.${BUTTON_CLASS}`).forEach((b) => b.remove());
    void audio?.close().catch(() => undefined);
    removeStyle();
  };
}
