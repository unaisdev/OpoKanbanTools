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

export type EstimateSummaryOptions = {
  /** Column names (lowercase) left out of the sums, e.g. `done`. */
  excludeColumns: Set<string>;
  /** `estimate`: hours estimated; `remaining`: estimate minus time spent. */
  metric: 'estimate' | 'remaining';
  /** A task with several members counts its hours once, split between them. */
  split: boolean;
  /** Hours from which a person's chip is flagged; 0 = no limit. */
  capacity: number;
  /** First names beside the avatars (otherwise only in the tooltip). */
  names: boolean;
};

type Person = {
  id: string;
  estimate: number;
  spent: number;
  remaining: number;
  tasks: number;
  unestimated: number;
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

/**
 * "Horas por persona": chips in the board header with the hours estimated
 * (or still pending) on each person's cards, from the live cards.
 */
export function mountEstimateSummary(options: EstimateSummaryOptions): () => void {
  const removeStyle = mountStyle('estimate-summary-style', css);
  const me = getCurrentUserId();
  /** userId → `avatarimg_…` class, to draw the chip's photo. */
  const photos = new Map<string, string>();
  let lastKey = '';

  const compute = (): { people: Person[]; total: number } => {
    const columns = getColumnNames().map((n) => n.trim().toLowerCase());
    const byId = new Map<string, Person>();
    let total = 0;
    for (const card of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
      const column = columns[getCardColumnIndex(card)];
      if (column !== undefined && options.excludeColumns.has(column)) continue;
      const time = parseTaskTime(card.querySelector('.task-time')?.textContent ?? '');
      const members = membersOf(card, photos);
      const owners = members.length ? members : [UNASSIGNED];
      const share = options.split ? 1 / owners.length : 1;
      for (const id of owners) {
        let person = byId.get(id);
        if (!person) {
          person = { id, estimate: 0, spent: 0, remaining: 0, tasks: 0, unestimated: 0 };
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
      }
      if (time) {
        total += options.metric === 'remaining'
          ? Math.max(0, time.estimate - time.spent)
          : time.estimate;
      }
    }
    const value = (p: Person) => (options.metric === 'remaining' ? p.remaining : p.estimate);
    const people = [...byId.values()]
      .filter((p) => value(p) > 0 || p.id !== UNASSIGNED)
      .sort((a, b) => value(b) - value(a) || a.id.localeCompare(b.id));
    return { people, total };
  };

  const nameOf = (id: string): string =>
    id === UNASSIGNED
      ? 'Sin asignar'
      : (getBoardData()?.users.get(id)?.fullName.trim() || id);

  const tooltip = (p: Person, name: string): string => {
    const lines = [
      name,
      `${hoursText(p.estimate)} estimadas en ${p.tasks - p.unestimated} de ${p.tasks} tareas`,
      `${hoursText(p.spent)} registradas · quedan ${hoursText(p.remaining)}`,
    ];
    if (p.unestimated) lines.push(`${p.unestimated} sin estimar`);
    if (options.split) lines.push('Las tareas compartidas se reparten entre sus miembros.');
    return lines.join('\n');
  };

  const chip = (p: Person): HTMLElement => {
    const name = nameOf(p.id);
    const value = options.metric === 'remaining' ? p.remaining : p.estimate;
    const el = document.createElement('span');
    el.className = 'okt-est__chip';
    if (p.id && p.id === me) el.classList.add('okt-est__chip--me');
    if (p.id === UNASSIGNED) el.classList.add('okt-est__chip--none');
    if (options.capacity > 0 && value > options.capacity * 3600) {
      el.classList.add('okt-est__chip--over');
    }
    el.title = tooltip(p, name);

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

  const render = (): void => {
    const header = document.querySelector<HTMLElement>(HEADER_SELECTOR);
    if (!header) return;
    const { people, total } = compute();
    const key = JSON.stringify([people, total, [...photos.entries()]]);
    let bar = header.querySelector<HTMLElement>(`:scope > .${BAR_CLASS}`);
    if (bar && key === lastKey) return;
    lastKey = key;

    if (!bar) {
      bar = document.createElement('div');
      bar.className = BAR_CLASS;
      bar.classList.toggle('okt-est--names', options.names);
      bar.setAttribute('data-okt', 'estimate-summary');
      bar.addEventListener('scroll', () => updateFade(bar!), { passive: true });
      const actions = header.querySelector(':scope > .boardHeader-actions');
      header.insertBefore(bar, actions);
    }
    const sum = document.createElement('span');
    sum.className = 'okt-est__total';
    sum.textContent = `Σ ${hoursText(total)}`;
    sum.title =
      options.metric === 'remaining'
        ? 'Horas pendientes (estimado − registrado) en el tablero'
        : 'Horas estimadas en el tablero';
    bar.replaceChildren(sum, ...people.map(chip));
    updateFade(bar);
  };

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
  };

  const unwatchCards = watchElements(CARD_SELECTOR, render);
  const unwatchHeader = watchElements(HEADER_SELECTOR, render);
  // Deleted cards trigger no card mutation: re-check now and then (cheap,
  // and the bar is only rewritten when a sum changes).
  const poll = window.setInterval(render, 5000);
  window.addEventListener('resize', onResize);

  return () => {
    window.clearInterval(poll);
    window.removeEventListener('resize', onResize);
    unwatchCards();
    unwatchHeader();
    removeStyle();
    document.querySelectorAll(`.${BAR_CLASS}`).forEach((el) => el.remove());
  };
}
