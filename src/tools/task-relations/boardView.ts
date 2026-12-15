import type { Relation, RelationKind } from './relations';
import { CHECK_ICON, WAIT_ICON, escapeHtml, linkTaskId } from './shared';

/**
 * Richer tiles in the "Board view" of an open task's Relations section.
 *
 * KanbanFlow draws each related task as a name in a mini board (board →
 * swimlane → column) and drops the relation type. Each tile gets the type,
 * its state, and, for tasks of this board, what its card shows: labels,
 * time spent / estimate, members and the PR / Sentry badges. Column headers
 * get a count. Only nodes marked `data-okt` are added; the tiles keep
 * KanbanFlow's link, so clicking still opens the task.
 */

export type BoardViewContext = {
  relations: Relation[];
  /** The open task is finished (it no longer waits or blocks). */
  selfDone: boolean;
  isDone: (column: string) => boolean;
  /** The task's card on the board, when it is there. */
  cardOf: (taskId: string) => HTMLElement | null;
  /** Member names of a task of this board (page snapshot). */
  memberNames: (taskId: string) => string[];
};

export type TileState = 'done' | 'waiting' | 'blocked' | 'open';

const SHORT_KIND: Record<RelationKind, string> = {
  dependsOn: 'Depende de',
  requiredBy: 'Requerida por',
  relatesTo: 'Relacionada',
};

const STATE_TEXT: Record<TileState, string> = {
  done: `${CHECK_ICON}Terminada`,
  waiting: `${WAIT_ICON}Pendiente`,
  blocked: 'Espera a esta',
  open: '',
};

const CLOCK_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.75" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 5v3.25l2 1.25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

const MAX_LABELS = 4;
const MAX_AVATARS = 3;

/** Minutes in a KanbanFlow duration such as `4h 49m`, `30m` or `0h`. */
function minutes(text: string): number | null {
  const m = text.trim().match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/i);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

/** `spent / estimate` from the card's time chip, and whether it went over. */
function timeOf(card: HTMLElement): { text: string; over: boolean } | null {
  const text = card.querySelector('.task-time')?.textContent?.trim() ?? '';
  if (!text) return null;
  const [spent, estimate] = text.split('/').map((part) => minutes(part));
  return { text, over: spent != null && estimate != null && estimate > 0 && spent > estimate };
}

export function tileState(kind: RelationKind | undefined, done: boolean, selfDone: boolean): TileState {
  if (done) return 'done';
  if (kind === 'dependsOn' && !selfDone) return 'waiting';
  if (kind === 'requiredBy' && !selfDone) return 'blocked';
  return 'open';
}

/** Column name without the count this module appends to it. */
function columnName(header: Element | null): string {
  if (!header) return '';
  return [...header.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();
}

function cloneMarked(el: Element): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.setAttribute('data-okt', 'task-relations');
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  return copy;
}

function decorateTile(tile: HTMLElement, column: string, swimlane: string, board: string, ctx: BoardViewContext): void {
  const id = linkTaskId(tile.getAttribute('href'));
  const rel = id ? ctx.relations.find((r) => r.taskId === id) : undefined;
  const done = ctx.isDone(column);
  const state = tileState(rel?.kind, done, ctx.selfDone);
  const card = id ? ctx.cardOf(id) : null;

  const labels = card
    ? [...card.querySelectorAll<HTMLElement>(':scope > .task-labels > .task-label')]
    : [];
  const avatars = card
    ? [...card.querySelectorAll<HTMLElement>('.task-avatars > .task-avatar')]
    : [];
  const badges = card
    ? [...card.querySelectorAll<HTMLElement>(':scope > .okt-card-badges > :is(.okt-pr, .okt-sentry)')]
    : [];
  const time = card ? timeOf(card) : null;
  const members = id ? ctx.memberNames(id) : [];

  const view = JSON.stringify([
    rel?.kind,
    state,
    labels.map((l) => [l.textContent, l.getAttribute('style'), l.dataset.oktLabelKind]),
    avatars.map((a) => a.className),
    badges.map((b) => [b.className, b.textContent, b.getAttribute('data-state')]),
    time,
    members,
  ]);

  let box = tile.querySelector<HTMLElement>(':scope > .okt-rbv');
  if (box?.dataset.view === view) return;

  if (rel) tile.setAttribute('data-okt-rbv-kind', rel.kind);
  else tile.removeAttribute('data-okt-rbv-kind');
  tile.setAttribute('data-okt-rbv-state', state);

  const name = tile.querySelector('.relationBoardView-taskName')?.textContent?.trim() ?? rel?.name ?? '';
  const where = [board, column, swimlane].filter(Boolean).join(' · ');
  tile.title = [
    name,
    where,
    rel ? `${SHORT_KIND[rel.kind]}${state === 'open' ? '' : ` · ${STATE_TEXT[state].replace(/<[^>]+>/g, '')}`}` : '',
    members.length ? `Personas: ${members.join(', ')}` : '',
    time ? `Tiempo: ${time.text}${time.over ? ' (por encima de lo estimado)' : ''}` : '',
    labels.length ? `Etiquetas: ${labels.map((l) => l.textContent?.trim()).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (!box) {
    box = document.createElement('span');
    box.className = 'okt-rbv';
    box.setAttribute('data-okt', 'task-relations');
    tile.appendChild(box);
  }
  box.dataset.view = view;

  const head = `<span class="okt-rbv__head">${rel ? `<span class="okt-rbv__kind">${SHORT_KIND[rel.kind]}</span>` : ''}${STATE_TEXT[state] ? `<span class="okt-rbv__state" data-state="${state}">${STATE_TEXT[state]}</span>` : ''}</span>`;
  const foot =
    time || avatars.length || badges.length
      ? `<span class="okt-rbv__foot">${time ? `<span class="okt-rbv__time"${time.over ? ' data-over' : ''}>${CLOCK_ICON}${escapeHtml(time.text)}</span>` : ''}<span class="okt-rbv__badges"></span><span class="okt-rbv__avatars"></span></span>`
      : '';
  box.innerHTML = `${head}${labels.length ? '<span class="okt-rbv__labels"></span>' : ''}${foot}`;

  const labelBox = box.querySelector('.okt-rbv__labels');
  if (labelBox) {
    for (const label of labels.slice(0, MAX_LABELS)) labelBox.appendChild(cloneMarked(label));
    if (labels.length > MAX_LABELS) {
      const more = document.createElement('span');
      more.className = 'okt-rbv__more';
      more.textContent = `+${labels.length - MAX_LABELS}`;
      labelBox.appendChild(more);
    }
  }
  const badgeBox = box.querySelector('.okt-rbv__badges');
  for (const badge of badges) {
    const copy = cloneMarked(badge);
    copy.removeAttribute('title');
    copy.setAttribute('tabindex', '-1');
    badgeBox?.appendChild(copy);
  }
  const avatarBox = box.querySelector('.okt-rbv__avatars');
  for (const avatar of avatars.slice(0, MAX_AVATARS)) avatarBox?.appendChild(cloneMarked(avatar));
  if (avatarBox && avatars.length > MAX_AVATARS) {
    const more = document.createElement('span');
    more.className = 'okt-rbv__more';
    more.textContent = `+${avatars.length - MAX_AVATARS}`;
    avatarBox.appendChild(more);
  }
}

/** Decorates the board view of `section` (no-op in list view). */
export function decorateBoardView(section: HTMLElement, ctx: BoardViewContext): void {
  const view = section.querySelector<HTMLElement>('.taskDetails-relationBoardView');
  if (!view) return;
  for (const boardEl of view.querySelectorAll<HTMLElement>('.relationBoardView-board')) {
    const board = boardEl.querySelector('.relationBoardView-boardName')?.textContent?.trim() ?? '';
    for (const lane of boardEl.querySelectorAll<HTMLElement>('.relationBoardView-swimlane')) {
      const swimlane = lane.querySelector('.relationBoardView-swimlaneName')?.textContent?.trim() ?? '';
      for (const columnEl of lane.querySelectorAll<HTMLElement>('.relationBoardView-column')) {
        const header = columnEl.querySelector<HTMLElement>('.relationBoardView-columnName');
        const column = columnName(header);
        const tiles = [...columnEl.querySelectorAll<HTMLElement>('.relationBoardView-task')];
        columnEl.toggleAttribute('data-okt-rbv-done', ctx.isDone(column));
        for (const tile of tiles) decorateTile(tile, column, swimlane, board, ctx);

        const finished = tiles.filter((t) => t.getAttribute('data-okt-rbv-state') === 'done').length;
        columnEl.toggleAttribute('data-okt-rbv-all-done', tiles.length > 0 && finished === tiles.length);
        if (header) {
          let count = header.querySelector<HTMLElement>(':scope > .okt-rbv-count');
          if (!count) {
            count = document.createElement('span');
            count.className = 'okt-rbv-count';
            count.setAttribute('data-okt', 'task-relations');
            header.appendChild(count);
          }
          const text = String(tiles.length);
          if (count.textContent !== text) count.textContent = text;
        }
      }
    }
  }
}

/** Removes everything `decorateBoardView` added. */
export function cleanBoardView(root: ParentNode = document): void {
  root.querySelectorAll('.okt-rbv, .okt-rbv-count').forEach((el) => el.remove());
  root
    .querySelectorAll('[data-okt-rbv-kind], [data-okt-rbv-state], [data-okt-rbv-done], [data-okt-rbv-all-done]')
    .forEach((el) => {
      el.removeAttribute('data-okt-rbv-kind');
      el.removeAttribute('data-okt-rbv-state');
      el.removeAttribute('data-okt-rbv-done');
      el.removeAttribute('data-okt-rbv-all-done');
    });
}
