import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import type { FireCategory } from './categories';
import css from './fireAlert.css?inline';

/**
 * Red warning on a collapsed "fires" swimlane that still has open tasks,
 * telling which area they belong to (app, front, aula… by task label).
 *
 * KanbanFlow keeps a collapsed swimlane's tasks in the DOM (hidden) and only
 * toggles `.swimlane-collapsed` on the row — a class change the shared DOM
 * watcher does not see. So the marks are kept up to date on every row of a
 * fires swimlane and the CSS only shows them while the row is collapsed.
 *
 * Marks: `data-okt-fire="<n>"` on the row and on each cell with fires (its
 * count is colored), `--okt-fire` (inline) with the category color when all
 * those fires share one category (red otherwise), and at the start of the
 * row a "🔥 N fuegos" button (expands the swimlane) plus one chip per
 * category ("app 2", "aula 1"…).
 */

export type FireAlertOptions = {
  /** Normalized swimlane names (see `normalizeName`). */
  swimlanes: string[];
  /** Count the tasks in the last column (Done) too. */
  includeDone: boolean;
  categories: FireCategory[];
};

const ROW_SELECTOR = '.board-table > tbody > tr.board-swimlane';
const FIRE_ATTR = 'data-okt-fire';
const BADGES_ID = 'fire-alert';

/** Lowercase, no accents, emoji or punctuation: "🔥 Fuegos!" → "fuegos". */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const plural = (n: number) => `${n} ${n === 1 ? 'fuego' : 'fuegos'}`;

function setAttr(el: Element, value: string | null): void {
  if (value === null) {
    if (el.hasAttribute(FIRE_ATTR)) el.removeAttribute(FIRE_ATTR);
  } else if (el.getAttribute(FIRE_ATTR) !== value) {
    el.setAttribute(FIRE_ATTR, value);
  }
}

function setColor(el: HTMLElement, color: string | null): void {
  const current = el.style.getPropertyValue('--okt-fire');
  if (color === null) {
    if (current) el.style.removeProperty('--okt-fire');
  } else if (current !== color) {
    el.style.setProperty('--okt-fire', color);
  }
}

function clearRow(row: HTMLElement): void {
  for (const el of [row, ...row.querySelectorAll<HTMLElement>(`[${FIRE_ATTR}]`)]) {
    setAttr(el, null);
    setColor(el, null);
  }
  row.querySelector(`[data-okt="${BADGES_ID}"]`)?.remove();
}

/** Categories of each task (by its labels). */
function categoriesOf(task: Element, categories: FireCategory[]): FireCategory[] {
  const labels = Array.from(task.querySelectorAll('.task-label'), (l) =>
    (l.textContent ?? '').trim().toLowerCase(),
  );
  return categories.filter((c) => labels.some((label) => c.match(label)));
}

/** The shared category color when every task has exactly the same single one. */
function sharedColor(perTask: FireCategory[][]): string | null {
  const first = perTask[0]?.[0];
  if (!first) return null;
  return perTask.every((cats) => cats.length === 1 && cats[0] === first) ? first.color : null;
}

export function mountFireAlert(options: FireAlertOptions): () => void {
  const removeStyle = mountStyle('fire-alert-style', css);
  const names = new Set(options.swimlanes);

  const renderBadges = (
    row: HTMLElement,
    total: number,
    counts: Map<FireCategory, number>,
    color: string | null,
  ) => {
    const host = row.querySelector('td.board-taskListCell .board-taskListCellHeader-inner');
    if (!host) return;
    const chips = options.categories
      .filter((c) => counts.has(c))
      .map((c) => ({ category: c, count: counts.get(c) ?? 0 }));
    const signature = `${total}|${color ?? ''}|${chips.map((c) => `${c.category.name}:${c.count}:${c.category.color}`).join(',')}`;
    let box = row.querySelector<HTMLElement>(`[data-okt="${BADGES_ID}"]`);
    if (box?.dataset.oktSignature === signature) return;
    if (!box) {
      box = document.createElement('span');
      box.className = 'okt-fire-badges';
      box.setAttribute('data-okt', BADGES_ID);
      host.prepend(box);
    }
    box.dataset.oktSignature = signature;
    // Own color: the box sits in the first cell, which may have another one.
    box.style.setProperty('--okt-fire', color ?? 'var(--okt-fire-default)');

    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'okt-fire-badge';
    main.textContent = `🔥 ${plural(total)}`;
    const detail = chips.map((c) => `${c.category.name}: ${c.count}`).join(', ');
    main.title = `${plural(total)} en este swimlane${detail ? ` (${detail})` : ''} — clic para desplegarlo`;
    main.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      row.querySelector<HTMLElement>('.board-swimlane-expand')?.click();
    });

    const chipEls = chips.map(({ category, count }) => {
      const chip = document.createElement('span');
      chip.className = 'okt-fire-chip';
      chip.style.setProperty('--okt-fire-chip', category.color);
      chip.textContent = `${category.name} ${count}`;
      chip.title = `${plural(count)} de ${category.name}`;
      return chip;
    });
    box.replaceChildren(main, ...chipEls);
  };

  const update = (rows: HTMLElement[]) => {
    for (const row of rows) {
      const name = normalizeName(row.querySelector('.board-swimlane-name')?.textContent ?? '');
      if (!name || !names.has(name)) {
        clearRow(row);
        continue;
      }
      const rowTasks: FireCategory[][] = [];
      const counts = new Map<FireCategory, number>();
      for (const cell of row.querySelectorAll<HTMLElement>(':scope > td.board-taskListCell')) {
        const skip = !options.includeDone && cell.classList.contains('column-last');
        const tasks = skip ? [] : Array.from(cell.querySelectorAll('.task[data-taskid]'));
        const perTask = tasks.map((task) => categoriesOf(task, options.categories));
        for (const cats of perTask) {
          for (const c of cats) counts.set(c, (counts.get(c) ?? 0) + 1);
        }
        rowTasks.push(...perTask);
        setAttr(cell, tasks.length ? String(tasks.length) : null);
        setColor(cell, tasks.length ? sharedColor(perTask) : null);
      }
      const total = rowTasks.length;
      const rowColor = total ? sharedColor(rowTasks) : null;
      setAttr(row, total ? String(total) : null);
      setColor(row, rowColor);
      if (!total) {
        row.querySelector(`[data-okt="${BADGES_ID}"]`)?.remove();
        continue;
      }
      renderBadges(row, total, counts, rowColor);
    }
  };

  const unwatch = watchElements(ROW_SELECTOR, update);

  return () => {
    unwatch();
    document.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach(clearRow);
    removeStyle();
  };
}
