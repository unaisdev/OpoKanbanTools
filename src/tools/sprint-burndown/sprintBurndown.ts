import { getBoardData, getCardColumnIndex, getColumnNames } from '@/src/inject/boardData';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { parseDuration, parseTaskTime } from '../time-progress/timeProgress';
import {
  computeBurndown,
  dayKey,
  sprintWindow,
  type Burndown,
  type SprintTask,
  type SprintWindow,
} from './burndown';
import { burndownChart, burndownTable, longDay, sparkline } from './chart';
import css from './sprintBurndown.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const HEADER_SELECTOR = '.boardHeader';
const CHIP_CLASS = 'okt-burn';
const PANEL_CLASS = 'okt-burn-panel';

export type SprintBurndownOptions = {
  /** First day (`YYYY-MM-DD`) of any sprint; sprints repeat every `length` days. */
  sprintStart: string;
  length: number;
  unit: 'hours' | 'tasks';
  /** Lowercase swimlane names to include; empty = all. */
  swimlanes: Set<string>;
  /** Lowercase names of the columns where tasks are finished. */
  doneColumns: Set<string>;
  /** Lowercase names of columns left out entirely. */
  excludeColumns: Set<string>;
};

function hoursText(hours: number): string {
  const rounded = hours >= 10 ? Math.round(hours) : Math.round(hours * 10) / 10;
  return `${String(rounded).replace('.', ',')}h`;
}

function tasksText(count: number): string {
  const rounded = Math.round(count * 10) / 10;
  return String(rounded).replace('.', ',');
}

/** Swimlane name of a card's row (empty on boards without swimlanes). */
function swimlaneOf(card: HTMLElement): string {
  const row = card.closest('tr');
  return (
    row?.querySelector(':scope > .board-swimlane-header .board-swimlane-name')?.textContent ?? ''
  ).trim();
}

/**
 * Day of a card in a column grouped by date (Done): `Today`, `Yesterday` or
 * `Wednesday, 9 December`. Used for tasks finished after the page loaded.
 */
function groupDay(card: HTMLElement, now: Date): string | null {
  const label = card.closest('.task-group')?.querySelector(':scope > .task-groupLabel');
  if (!label) return null;
  const text = Array.from(label.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '')
    .join('')
    .trim()
    .toLowerCase();
  if (text === 'today') return dayKey(now);
  if (text === 'yesterday') return dayKey(new Date(now.getTime() - 86_400_000));
  const date = new Date(`${text.replace(/^[a-z]+,\s*/, '')} ${now.getFullYear()}`);
  if (Number.isNaN(date.getTime())) return null;
  if (date > now) date.setFullYear(date.getFullYear() - 1);
  return dayKey(date);
}

type Collected = { tasks: SprintTask[]; partial: string[] };

/**
 * "Burndown del sprint": header chip with what is left of the sprint and a
 * sparkline; click opens the full chart against the ideal line.
 */
export function mountSprintBurndown(options: SprintBurndownOptions): () => void {
  const removeStyle = mountStyle('sprint-burndown-style', css);
  const hours = options.unit === 'hours';
  const format = hours ? hoursText : tasksText;
  let lastKey = '';
  let latest: { burndown: Burndown; sprint: SprintWindow; partial: string[] } | null = null;
  let panel: HTMLElement | null = null;

  const collect = (sprint: SprintWindow, now: Date): Collected => {
    const data = getBoardData();
    const todayKey = dayKey(now);
    const columns = getColumnNames().map((n) => n.trim().toLowerCase());
    const doneIds = new Set(
      (data?.columns ?? [])
        .filter((c) => options.doneColumns.has(c.name.trim().toLowerCase()))
        .map((c) => c.id),
    );
    const tasks: SprintTask[] = [];

    for (const card of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
      const column = columns[getCardColumnIndex(card)];
      if (column === undefined || options.excludeColumns.has(column)) continue;
      if (options.swimlanes.size && !options.swimlanes.has(swimlaneOf(card).toLowerCase())) continue;

      const id = card.dataset.taskid ?? '';
      const snap = data?.tasks.get(id);
      const done = options.doneColumns.has(column);
      const text = card.querySelector('.task-time')?.textContent ?? '';
      const time = parseTaskTime(text);
      const estimate = time?.estimate ?? snap?.estimate ?? null;
      // Finished cards often show only the time spent ("2h 29m").
      const spent = time?.spent ?? parseDuration(text) ?? snap?.spent ?? 0;

      let value: number;
      let unestimated = false;
      if (!hours) value = 1;
      else if (estimate) value = estimate / 3600;
      else if (done) value = spent / 3600;
      else {
        value = 0;
        unestimated = true;
      }

      const finishedOn = done
        ? ((snap && doneIds.has(snap.columnId) ? snap.finishedOn : null) ??
          groupDay(card, now) ??
          todayKey)
        : null;
      tasks.push({
        id,
        value,
        createdOn: snap?.createdAt ? dayKey(new Date(snap.createdAt)) : snap ? null : todayKey,
        finishedOn,
        unestimated,
      });
    }

    // Done cells KanbanFlow loaded only partly: finished tasks may be missing.
    const first = sprint.days[0]!;
    const lanes = new Map((data?.swimlanes ?? []).map((s) => [s.id, s.name]));
    const partial = (data?.partialCells ?? [])
      .filter((c) => doneIds.has(c.columnId) && c.before !== null && c.before >= first)
      .map((c) => (c.swimlaneId ? (lanes.get(c.swimlaneId) ?? '') : ''))
      .filter((name) => !options.swimlanes.size || options.swimlanes.has(name.toLowerCase()));
    return { tasks, partial: [...new Set(partial)] };
  };

  const statusText = (b: Burndown): string => {
    const gap = Math.abs(b.gap);
    if (b.status === 'ok') {
      return b.gap < 0 ? `${format(gap)} por delante de lo ideal` : 'En línea con lo ideal';
    }
    return `${format(gap)} por detrás de lo ideal`;
  };

  const statusIcon = (b: Burndown): string => (b.status === 'ok' ? '✓' : b.status === 'warn' ? '▲' : '▲▲');

  const unitLabel = hours ? 'horas estimadas' : 'tareas';

  const closePanel = (): void => {
    panel?.remove();
    panel = null;
    document.querySelector(`.${CHIP_CLASS}`)?.setAttribute('aria-expanded', 'false');
  };

  const renderPanel = (): void => {
    if (!panel || !latest) return;
    const { burndown: b, sprint, partial } = latest;
    const last = new Date(sprint.end.getTime() - 86_400_000);
    const range = `${longDay(dayKey(sprint.start))} – ${longDay(dayKey(last))}`;

    const head = document.createElement('div');
    head.className = 'okt-burn-panel__head';
    const title = document.createElement('div');
    title.className = 'okt-burn-panel__title';
    title.textContent = 'Burndown del sprint';
    const sub = document.createElement('div');
    sub.className = 'okt-burn-panel__sub';
    sub.textContent = `${range} · ${unitLabel}${options.swimlanes.size ? ` · ${[...options.swimlanes].join(', ')}` : ''}`;
    head.append(title, sub);

    const stat = document.createElement('div');
    stat.className = 'okt-burn-panel__stat';
    const value = document.createElement('strong');
    value.textContent = format(b.current.remaining ?? 0);
    const of = document.createElement('span');
    of.textContent = `pendiente de ${format(b.initial)}`;
    const status = document.createElement('span');
    status.className = `okt-burn-panel__status okt-burn--${b.status}`;
    status.textContent = `${statusIcon(b)} ${statusText(b)}`;
    stat.append(value, of, status);

    const chart = burndownChart(b, { format });
    const table = burndownTable(b, format);
    table.hidden = true;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'okt-burn-panel__toggle';
    toggle.textContent = 'Ver tabla';
    toggle.addEventListener('click', () => {
      table.hidden = !table.hidden;
      chart.hidden = !table.hidden;
      toggle.textContent = table.hidden ? 'Ver tabla' : 'Ver gráfica';
    });

    const notes = document.createElement('ul');
    notes.className = 'okt-burn-panel__notes';
    const note = (text: string) => {
      const li = document.createElement('li');
      li.textContent = text;
      notes.append(li);
    };
    note(`${b.tasks} tareas en el sprint.`);
    if (hours && b.unestimated) {
      note(`${b.unestimated} tareas abiertas sin estimar no suman horas.`);
    }
    if (hours) note('Las tareas terminadas sin estimación cuentan con su tiempo registrado.');
    if (partial.length) {
      note(
        `Done no está cargado entero${partial[0] ? ` en ${partial.join(', ')}` : ''}: pulsa «Show more» para incluir todo lo terminado en el sprint.`,
      );
    }
    note('Se usa la estimación actual de cada tarea; las tareas añadidas cuentan desde el día en que se crearon.');

    panel.replaceChildren(head, stat, chart, table, toggle, notes);
  };

  const placePanel = (): void => {
    const chip = document.querySelector<HTMLElement>(`.${CHIP_CLASS}`);
    if (!panel || !chip) return;
    const box = chip.getBoundingClientRect();
    const width = panel.offsetWidth;
    const left = Math.min(Math.max(8, box.right - width), window.innerWidth - width - 8);
    panel.style.left = `${left}px`;
    panel.style.top = `${box.bottom + 8}px`;
  };

  const openPanel = (): void => {
    if (panel) return closePanel();
    panel = document.createElement('div');
    panel.className = PANEL_CLASS;
    panel.setAttribute('data-okt', 'sprint-burndown');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Burndown del sprint');
    document.body.append(panel);
    renderPanel();
    placePanel();
    document.querySelector(`.${CHIP_CLASS}`)?.setAttribute('aria-expanded', 'true');
  };

  const render = (): void => {
    const header = document.querySelector<HTMLElement>(HEADER_SELECTOR);
    if (!header) return;
    const now = new Date();
    const sprint = sprintWindow(options.sprintStart, options.length, now);

    let chip = header.querySelector<HTMLElement>(`:scope > .${CHIP_CLASS}`);
    if (!chip) {
      const button = document.createElement('button');
      button.type = 'button';
      chip = button;
      chip.className = CHIP_CLASS;
      chip.setAttribute('data-okt', 'sprint-burndown');
      chip.setAttribute('aria-haspopup', 'dialog');
      chip.setAttribute('aria-expanded', 'false');
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (latest) openPanel();
      });
      header.insertBefore(chip, header.querySelector(':scope > .boardHeader-actions'));
      lastKey = '';
    }

    if (!sprint) {
      if (lastKey === 'unset') return;
      lastKey = 'unset';
      latest = null;
      chip.className = `${CHIP_CLASS} ${CHIP_CLASS}--unset`;
      chip.textContent = 'Burndown: configura el sprint';
      chip.title = 'Indica el inicio de un sprint (AAAA-MM-DD) y su duración en las opciones de «Burndown del sprint».';
      return;
    }

    const { tasks, partial } = collect(sprint, now);
    const burndown = computeBurndown(tasks, sprint, dayKey(now));
    const key = JSON.stringify([burndown.points, partial, sprint.days[0]]);
    if (key === lastKey) return;
    lastKey = key;
    latest = { burndown, sprint, partial };

    const value = document.createElement('span');
    value.className = 'okt-burn__value';
    value.textContent = format(burndown.current.remaining ?? 0);
    const mark = document.createElement('span');
    mark.className = 'okt-burn__mark';
    mark.textContent = statusIcon(burndown);
    chip.className = `${CHIP_CLASS} ${CHIP_CLASS}--${burndown.status}`;
    chip.replaceChildren(sparkline(burndown), value, mark);
    chip.title = [
      'Burndown del sprint',
      `${format(burndown.current.remaining ?? 0)} pendiente de ${format(burndown.initial)} (${unitLabel})`,
      statusText(burndown),
      partial.length ? 'Done no está cargado entero: puede faltar trabajo terminado.' : '',
      'Clic para ver la gráfica.',
    ]
      .filter(Boolean)
      .join('\n');
    renderPanel();
  };

  const onDocClick = (e: MouseEvent): void => {
    if (!panel) return;
    const target = e.target as Node;
    if (panel.contains(target) || document.querySelector(`.${CHIP_CLASS}`)?.contains(target)) return;
    closePanel();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && panel) {
      e.stopPropagation();
      closePanel();
    }
  };

  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', placePanel);
  const unwatchCards = watchElements(CARD_SELECTOR, render);
  const unwatchHeader = watchElements(HEADER_SELECTOR, render);
  // Deleted / moved cards and the day changing: re-check now and then (cheap,
  // the chip is only rewritten when a value changes).
  const poll = window.setInterval(render, 5000);

  return () => {
    window.clearInterval(poll);
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', placePanel);
    unwatchCards();
    unwatchHeader();
    closePanel();
    removeStyle();
    document.querySelectorAll(`.${CHIP_CLASS}`).forEach((el) => el.remove());
  };
}
