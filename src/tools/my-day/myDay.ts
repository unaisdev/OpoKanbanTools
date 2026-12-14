import {
  getBoardData,
  getCardColumnIndex,
  getColumnNames,
  getCurrentUserId,
  type TimeSegment,
} from '@/src/inject/boardData';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { membersOf } from '../estimate-summary/estimateSummary';
import css from './myDay.css?inline';

const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const BUTTON_CLASS = 'okt-myday-toggle';
const PANEL_CLASS = 'okt-myday';
const TASK_URL = 'https://kanbanflow.com/t/';

export type MyDayOptions = {
  /** Lowercase names of the columns where tasks are finished. */
  doneColumns: Set<string>;
  /** Lowercase names of columns left out of the panel. */
  hideColumns: Set<string>;
};

type Item = {
  id: string;
  name: string;
  /** `1h 5m / 4h` chip text as KanbanFlow shows it. */
  time: string;
  /** Seconds logged today. */
  today: number;
  running: boolean;
};

type Group = { column: string; items: Item[] };

const calendarIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/></svg>`;

function startOfDay(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Seconds → `3h 05m` / `25m`. */
function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** `1:02:03` / `12:34` → seconds. */
function clockSeconds(text: string): number | null {
  const parts = text.trim().split(':').map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Done group label of a card (`Today`, `Wednesday, 9 December`) as a day. */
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
  return Number.isNaN(date.getTime()) ? null : dayKey(date);
}

/**
 * Follows the header timer after page load: finished stretches are kept in
 * memory, so "logged today" stays right without reloading.
 */
class TimerTracker {
  /** Stretches finished since the page loaded. */
  readonly finished: TimeSegment[] = [];
  runningTask: string | null = null;
  since: number | null = null;

  constructor() {
    const timer = getBoardData()?.timer;
    if (timer?.running && timer.since !== null) {
      this.runningTask = timer.taskId;
      this.since = timer.since;
    }
  }

  /** Reads the header timer and the timer-selected card. */
  update(now: number): void {
    const running = Boolean(document.querySelector('.collapsedTimer--running'));
    const task =
      document.querySelector<HTMLElement>('.task--selectedByTimer')?.dataset.taskid ?? null;
    if (!running) {
      this.close(now);
      return;
    }
    if (this.since !== null && task && task !== this.runningTask) this.close(now);
    if (this.since === null) {
      // Started after page load: the stopwatch clock says for how long.
      const clock = document.querySelector('.collapsedTimer-clockText')?.textContent ?? '';
      const mode = getBoardData()?.timer?.mode;
      const elapsed = mode === 'pomodoro' ? null : clockSeconds(clock);
      this.since = elapsed !== null ? now - elapsed * 1000 : now;
    }
    this.runningTask = task ?? this.runningTask;
  }

  private close(now: number): void {
    if (this.since !== null && this.runningTask && now > this.since) {
      this.finished.push({ taskId: this.runningTask, start: this.since, end: now });
    }
    this.since = null;
    this.runningTask = null;
  }

  /** Seconds logged today per task (snapshot + since load + running). */
  today(now: Date): Map<string, number> {
    const from = startOfDay(now);
    const to = now.getTime();
    const segments = [...(getBoardData()?.todayLog ?? []), ...this.finished];
    if (this.since !== null && this.runningTask) {
      segments.push({ taskId: this.runningTask, start: this.since, end: to });
    }
    const perTask = new Map<string, number>();
    for (const s of segments) {
      const seconds = (Math.min(s.end, to) - Math.max(s.start, from)) / 1000;
      if (seconds > 0) perTask.set(s.taskId, (perTask.get(s.taskId) ?? 0) + seconds);
    }
    return perTask;
  }
}

/**
 * "Mi día": header button with a panel of my tasks by column, the timer,
 * the time logged today and what I finished today, ready to copy for the
 * daily.
 */
export function mountMyDay(options: MyDayOptions): () => void {
  const removeStyle = mountStyle('my-day-style', css);
  const me = getCurrentUserId();
  const photos = new Map<string, string>();
  const tracker = new TimerTracker();
  let panel: HTMLElement | null = null;
  let lastKey = '';

  const collect = (now: Date) => {
    const perTask = tracker.today(now);
    const columns = getColumnNames();
    const groups = new Map<string, Item[]>();
    const finished: Item[] = [];
    const today = dayKey(now);
    const seen = new Set<string>();

    for (const card of document.querySelectorAll<HTMLElement>('.task[data-taskid]')) {
      const id = card.dataset.taskid ?? '';
      if (!id || seen.has(id) || !me || !membersOf(card, photos).includes(me)) continue;
      seen.add(id);
      const column = columns[getCardColumnIndex(card)] ?? '';
      const key = column.trim().toLowerCase();
      const item: Item = {
        id,
        name: (card.querySelector('.task-name')?.textContent ?? '').trim(),
        time: (card.querySelector('.task-time')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        today: perTask.get(id) ?? 0,
        running: tracker.runningTask === id && tracker.since !== null,
      };
      if (options.doneColumns.has(key)) {
        if (groupDay(card, now) === today) finished.push(item);
        continue;
      }
      if (options.hideColumns.has(key)) continue;
      if (!groups.has(column)) groups.set(column, []);
      groups.get(column)!.push(item);
    }

    const ordered: Group[] = columns
      .filter((c, i) => columns.indexOf(c) === i && groups.has(c))
      .map((column) => ({ column, items: groups.get(column)! }));
    const logged = [...perTask.values()].reduce((a, b) => a + b, 0);
    return { groups: ordered, finished, logged, perTask };
  };

  const openTask = (id: string): void => {
    closePanel();
    document.querySelector<HTMLElement>(`.task[data-taskid="${id}"] .task-name`)?.click();
  };

  const dailyText = (now: Date, data: ReturnType<typeof collect>): string => {
    const date = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const lines = [`Mi día · ${date} · ${durationText(data.logged)} registradas`];
    const list = (title: string, items: Item[]) => {
      if (!items.length) return;
      lines.push('', `${title}:`);
      for (const item of items) {
        const today = item.today >= 60 ? ` (hoy ${durationText(item.today)})` : '';
        lines.push(`- ${item.name}${today} ${TASK_URL}${item.id}`);
      }
    };
    for (const group of data.groups) list(group.column, group.items);
    list('Terminado hoy', data.finished);
    return lines.join('\n');
  };

  const itemRow = (item: Item): HTMLElement => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'okt-myday__item';
    if (item.running) row.classList.add('okt-myday__item--running');
    row.title = `Abrir «${item.name}»`;
    row.addEventListener('click', () => openTask(item.id));
    const name = document.createElement('span');
    name.className = 'okt-myday__name';
    name.textContent = item.name;
    const meta = document.createElement('span');
    meta.className = 'okt-myday__meta';
    const parts: string[] = [];
    if (item.running) parts.push('● en marcha');
    if (item.today >= 60) parts.push(`hoy ${durationText(item.today)}`);
    if (item.time) parts.push(item.time);
    meta.textContent = parts.join(' · ');
    row.append(name, meta);
    return row;
  };

  const section = (title: string, items: Item[]): HTMLElement => {
    const box = document.createElement('section');
    box.className = 'okt-myday__section';
    const head = document.createElement('div');
    head.className = 'okt-myday__sectionTitle';
    head.textContent = title;
    const count = document.createElement('span');
    count.className = 'okt-myday__count';
    count.textContent = String(items.length);
    head.append(count);
    box.append(head, ...items.map(itemRow));
    return box;
  };

  const renderPanel = (force = false): void => {
    if (!panel) return;
    const now = new Date();
    tracker.update(now.getTime());
    const data = collect(now);
    // Re-render on changes, and every minute for the logged time.
    const key = JSON.stringify([
      data.groups,
      data.finished,
      Math.floor(data.logged / 60),
      tracker.runningTask,
    ]);
    if (!force && key === lastKey) return;
    lastKey = key;

    const head = document.createElement('div');
    head.className = 'okt-myday__head';
    const title = document.createElement('div');
    title.className = 'okt-myday__title';
    title.textContent = 'Mi día';
    const date = document.createElement('div');
    date.className = 'okt-myday__date';
    date.textContent = now.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    const logged = document.createElement('div');
    logged.className = 'okt-myday__logged';
    const value = document.createElement('strong');
    value.textContent = durationText(data.logged);
    logged.append(value, ' registradas hoy');
    logged.title =
      'Tiempo de tu temporizador hoy: entradas guardadas hasta que cargó la página, más lo que ha contado desde entonces.';
    head.append(title, date, logged);

    const timer = document.createElement('div');
    timer.className = 'okt-myday__timer';
    const runningId = tracker.since !== null ? tracker.runningTask : null;
    if (runningId) {
      timer.classList.add('okt-myday__timer--running');
      const name =
        document.querySelector(`.task[data-taskid="${runningId}"] .task-name`)?.textContent?.trim() ??
        'Tarea';
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'okt-myday__timerTask';
      link.textContent = name;
      link.addEventListener('click', () => openTask(runningId));
      timer.append('● En marcha: ', link);
    } else {
      timer.textContent = 'Temporizador parado.';
    }

    const body = document.createElement('div');
    body.className = 'okt-myday__body';
    for (const group of data.groups) body.append(section(group.column, group.items));
    if (data.finished.length) body.append(section('Terminado hoy', data.finished));
    if (!data.groups.length && !data.finished.length) {
      const empty = document.createElement('p');
      empty.className = 'okt-myday__empty';
      empty.textContent = me
        ? 'No tienes tareas en el tablero.'
        : 'No se pudo saber quién eres en este tablero.';
      body.append(empty);
    }

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'okt-myday__copy';
    copy.textContent = 'Copiar para la daily';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dailyText(new Date(), collect(new Date())));
        copy.textContent = 'Copiado ✓';
      } catch {
        copy.textContent = 'No se pudo copiar';
      }
      window.setTimeout(() => (copy.textContent = 'Copiar para la daily'), 1800);
    });

    panel.replaceChildren(head, timer, body, copy);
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
    panel = document.createElement('div');
    panel.className = PANEL_CLASS;
    panel.setAttribute('data-okt', 'my-day');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Mi día');
    document.body.append(panel);
    renderPanel(true);
    placePanel();
    document.querySelector(`.${BUTTON_CLASS}`)?.setAttribute('aria-expanded', 'true');
  };

  const addButton = (containers: HTMLElement[]): void => {
    for (const container of containers) {
      if (container.querySelector(`:scope > .${BUTTON_CLASS}`)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `boardHeader-shortcut okt-header-btn ${BUTTON_CLASS}`;
      btn.setAttribute('data-okt', 'my-day');
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.title = 'Mi día: tus tareas, el temporizador y lo registrado hoy';
      btn.innerHTML = calendarIcon;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanel();
      });
      container.appendChild(btn);
    }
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

  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', placePanel);
  const unwatch = watchElements(HEADER_SELECTOR, addButton);
  // Follow the timer even with the panel closed, so stopped stretches count.
  const tick = window.setInterval(() => {
    if (panel) renderPanel();
    else tracker.update(Date.now());
  }, 2000);

  return () => {
    window.clearInterval(tick);
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', placePanel);
    unwatch();
    closePanel();
    removeStyle();
    document.querySelectorAll(`.${BUTTON_CLASS}`).forEach((el) => el.remove());
  };
}
