import { getBoardData, getCardColumnIndex, getColumnNames } from '@/src/inject/boardData';
import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  rescan,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import { cleanBoardView, decorateBoardView } from './boardView';
import { onPollingTab } from '@/src/inject/pollingTab';
import { RelationStore, type Relation } from './relations';
import {
  CHECK_ICON,
  KIND_LABEL,
  KIND_ORDER,
  LINK_ICON,
  WAIT_ICON,
  escapeHtml,
  linkTaskId,
} from './shared';
import css from './taskRelations.css?inline';

export type TaskRelationsOptions = {
  /** Column names (lower case) that count as finished. */
  doneColumns: Set<string>;
  /** Column names (lower case) whose cards get no badge (and no request). */
  skipColumns: Set<string>;
  /** Highlight the related cards while hovering a badge. */
  hoverHighlight: boolean;
};

const CARD_SELECTOR = '.task[data-taskid]';
const SECTION_SELECTOR = '.taskDetails-relationsSection';
const BADGE_SELECTOR = ':scope > .okt-card-badges > .okt-rel';
const HL_ATTR = 'data-okt-rel-hl';
const STATE_ATTR = 'data-okt-rel-state';
/** Lists are refreshed after 30 min (opening a task always reloads it). */
const TTL_MS = 30 * 60_000;
const REFRESH_MS = 5 * 60_000;
const HIDE_DONE_KEY = 'okt-relations-hide-done';
const HIDE_DONE_ATTR = 'data-okt-rel-hide-done';
/** Pauses Modo foco (focus-mode) so dimmed or hidden related cards show. */
const FOCUS_PAUSE_ATTR = 'data-okt-focus-paused';

type Summary = {
  list: Relation[];
  done: number;
  /** Dependencies of the task that are not finished. */
  waiting: Relation[];
  /** Unfinished tasks that depend on this one (only while it is unfinished). */
  blocking: Relation[];
  selfDone: boolean;
};

const cardOf = (taskId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`${CARD_SELECTOR}[data-taskid="${CSS.escape(taskId)}"]`);

const taskName = (card: HTMLElement | null): string =>
  (card?.querySelector('.task-name')?.textContent ?? '').trim();

/** Closest ancestor that scrolls vertically (the page when none does). */
function scrollParent(el: HTMLElement): Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

function readHideDone(): boolean {
  try {
    return localStorage.getItem(HIDE_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHideDone(value: boolean): void {
  try {
    if (value) localStorage.setItem(HIDE_DONE_KEY, '1');
    else localStorage.removeItem(HIDE_DONE_KEY);
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
}

/** Member names of a task of this board, from the page snapshot. */
function memberNames(taskId: string): string[] {
  const data = getBoardData();
  return (data?.tasks.get(taskId)?.memberIds ?? [])
    .map((id) => data?.users.get(id)?.fullName ?? '')
    .filter(Boolean);
}

/**
 * Makes KanbanFlow's task relations visible on the board and in the open task:
 * - card badge with finished / total related tasks, "Espera" when a dependency
 *   is unfinished and "Bloquea" when unfinished tasks depend on it;
 * - hovering the badge highlights the related cards; clicking it lists them
 *   (column, state, board) and opens them;
 * - in the open task, progress and state per relation, and a button that
 *   closes the task and keeps its relations highlighted on the board.
 */
export function mountTaskRelations(options: TaskRelationsOptions): () => void {
  const removeStyle = mountStyle('task-relations-style', css);
  const boardId = location.pathname.match(/\/board\/([^/?#]+)/)?.[1] ?? '';
  const store = new RelationStore(`okt-relations:${boardId}`, TTL_MS);
  /** Task whose relations are highlighted (hover or pinned). */
  let active: string | null = null;
  let pinned: string | null = null;
  let pop: HTMLElement | null = null;
  let popFor: string | null = null;
  let bar: HTMLElement | null = null;
  /** Last native relation list per task we reacted to (see onSections). */
  const seenLists = new Map<string, string>();

  const isDoneColumn = (column: string): boolean => options.doneColumns.has(column.toLowerCase());

  const columnOfCard = (card: HTMLElement | null, columns: string[]): string | null =>
    card ? (columns[getCardColumnIndex(card)] ?? null) : null;

  const isLocal = (r: Relation): boolean => !r.boardId || r.boardId === boardId;

  /** Live column of a related task (board DOM), else the one KanbanFlow sent. */
  const columnOf = (r: Relation, columns: string[]): string =>
    (isLocal(r) ? columnOfCard(cardOf(r.taskId), columns) : null) ?? r.column;

  const summarize = (taskId: string, columns: string[]): Summary | null => {
    const list = store.get(taskId);
    if (!list?.length) return null;
    const selfColumn = columnOfCard(cardOf(taskId), columns);
    const selfDone = selfColumn !== null && isDoneColumn(selfColumn);
    const doneOf = (r: Relation) => isDoneColumn(columnOf(r, columns));
    return {
      list,
      done: list.filter(doneOf).length,
      waiting: selfDone ? [] : list.filter((r) => r.kind === 'dependsOn' && !doneOf(r)),
      blocking: selfDone ? [] : list.filter((r) => r.kind === 'requiredBy' && !doneOf(r)),
      selfDone,
    };
  };

  const sorted = (list: Relation[]): Relation[] =>
    [...list].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));

  const whereText = (r: Relation, columns: string[]): string => {
    const column = columnOf(r, columns);
    return isLocal(r) ? column : `${r.boardName}${column ? ` · ${column}` : ''}`;
  };

  // ── Highlight ────────────────────────────────────────────────────────────

  const applyHighlight = (): void => {
    document.querySelectorAll(`[${HL_ATTR}]`).forEach((el) => el.removeAttribute(HL_ATTR));
    // Modo foco dims or hides other people's cards, related ones included:
    // pause it while highlighting (hover, list or pinned).
    const pauseFocus = Boolean(active);
    if (document.documentElement.hasAttribute(FOCUS_PAUSE_ATTR) !== pauseFocus) {
      const anchor = active ? cardOf(active) : null;
      const before = anchor?.getBoundingClientRect().top ?? null;
      document.documentElement.toggleAttribute(FOCUS_PAUSE_ATTR, pauseFocus);
      // In its "hide" style the hidden cards come back and push the hovered
      // card down: scroll by the same amount so it stays under the pointer.
      if (anchor && before !== null) {
        const delta = anchor.getBoundingClientRect().top - before;
        if (Math.abs(delta) > 1) scrollParent(anchor).scrollTop += delta;
      }
    }
    if (!active) return;
    document.documentElement.setAttribute(HL_ATTR, 'on');
    cardOf(active)?.setAttribute(HL_ATTR, 'self');
    for (const r of store.get(active) ?? []) {
      if (isLocal(r)) cardOf(r.taskId)?.setAttribute(HL_ATTR, r.kind);
    }
  };

  const setActive = (taskId: string | null): void => {
    if (active === taskId) return;
    active = taskId;
    applyHighlight();
  };

  const unpin = (): void => {
    pinned = null;
    bar?.remove();
    bar = null;
    setActive(null);
  };

  const pin = (taskId: string): void => {
    closePop();
    pinned = taskId;
    active = null;
    setActive(taskId);
    renderBar();
    const first = (store.get(taskId) ?? [])
      .filter(isLocal)
      .map((r) => cardOf(r.taskId))
      .find((card): card is HTMLElement => Boolean(card));
    const target = first ?? cardOf(taskId);
    const rect = target?.getBoundingClientRect();
    if (target && rect && (rect.top < 0 || rect.bottom > window.innerHeight || rect.left < 0 || rect.right > window.innerWidth)) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }
  };

  const renderBar = (): void => {
    if (!pinned) return;
    const list = store.get(pinned) ?? [];
    const onBoard = list.filter((r) => isLocal(r) && cardOf(r.taskId)).length;
    const elsewhere = list.length - onBoard;
    const name = taskName(cardOf(pinned));
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'okt-rel-bar';
      bar.setAttribute('data-okt', 'task-relations');
      bar.setAttribute('role', 'status');
      bar.addEventListener('click', (e) => {
        if ((e.target as Element).closest('[data-action="unpin"]')) unpin();
      });
      document.body.appendChild(bar);
    }
    const legend = KIND_ORDER.filter((k) => list.some((r) => r.kind === k))
      .map((k) => `<span class="okt-rel-bar__key" data-kind="${k}">${KIND_LABEL[k]}</span>`)
      .join('');
    bar.innerHTML = `<span class="okt-rel-bar__text">${LINK_ICON}<span class="okt-rel-bar__name">Relaciones de <b>${escapeHtml(name || 'la tarea')}</b></span><span class="okt-rel-bar__count">${onBoard} en el tablero${elsewhere ? `, ${elsewhere} en otros tableros` : ''}${document.documentElement.hasAttribute('data-okt-focus') ? ' · Modo foco en pausa' : ''}</span></span>${legend}<button type="button" class="okt-rel-bar__close" data-action="unpin" title="Quitar el resaltado (Esc)" aria-label="Quitar el resaltado">×</button>`;
  };

  // ── Opening tasks ────────────────────────────────────────────────────────

  const openTask = (taskId: string, otherBoard?: string): void => {
    closePop();
    if (otherBoard && otherBoard !== boardId) {
      window.open(`/t/${encodeURIComponent(taskId)}`, '_blank', 'noopener');
      return;
    }
    const card = cardOf(taskId);
    if (card && !card.classList.contains('task--hiddenByFilter')) {
      (card.querySelector<HTMLElement>('.task-name') ?? card).click();
    } else {
      location.hash = `#/task-details/${taskId}`;
    }
  };

  // ── Popover ──────────────────────────────────────────────────────────────

  function closePop(): void {
    pop?.remove();
    pop = null;
    popFor = null;
    document.removeEventListener('mousedown', onOutside, true);
    if (!pinned) setActive(null);
  }

  function onOutside(e: MouseEvent): void {
    const target = e.target as Element | null;
    if (target?.closest('.okt-rel-pop, .okt-rel')) return;
    closePop();
  }

  const openPop = (taskId: string, anchor: HTMLElement): void => {
    closePop();
    const columns = getColumnNames();
    const s = summarize(taskId, columns);
    if (!s) return;
    popFor = taskId;
    if (!pinned) setActive(taskId);
    pop = document.createElement('div');
    pop.className = 'okt-rel-pop';
    pop.setAttribute('data-okt', 'task-relations');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Relaciones de la tarea');

    const groups = KIND_ORDER.map((kind) => {
      const items = s.list.filter((r) => r.kind === kind);
      if (!items.length) return '';
      const rows = items
        .map((r) => {
          const column = columnOf(r, columns);
          const done = isDoneColumn(column);
          const state = done ? 'done' : kind === 'dependsOn' && !s.selfDone ? 'waiting' : 'open';
          return `<li><button type="button" class="okt-rel-pop__item" data-task="${escapeHtml(r.taskId)}" data-board="${escapeHtml(r.boardId)}" ${STATE_ATTR}="${state}" title="${escapeHtml(`${r.name}\n${isLocal(r) ? '' : `${r.boardName} · `}${column}${r.swimlane ? ` / ${r.swimlane}` : ''}${isLocal(r) ? '' : '\nSe abre en otra pestaña'}`)}"><span class="okt-rel-pop__dot ${r.color ? `taskBorderColorBg-${escapeHtml(r.color)}` : ''}"></span><span class="okt-rel-pop__name">${escapeHtml(r.name || r.taskId)}</span><span class="okt-rel-pop__where">${done ? CHECK_ICON : ''}${escapeHtml(whereText(r, columns))}${isLocal(r) ? '' : ' ↗'}</span></button></li>`;
        })
        .join('');
      return `<section class="okt-rel-pop__group" data-kind="${kind}"><h4>${KIND_LABEL[kind]} <span>${items.length}</span></h4><ul>${rows}</ul></section>`;
    }).join('');

    const pct = Math.round((s.done / s.list.length) * 100);
    const hasLocal = s.list.some((r) => isLocal(r) && cardOf(r.taskId));
    pop.innerHTML = `<header class="okt-rel-pop__head"><span>Relaciones</span><span class="okt-rel-progress" title="${s.done} de ${s.list.length} terminadas"><span class="okt-rel-progress__bar"><i style="width:${pct}%"></i></span>${s.done}/${s.list.length} terminadas</span></header>${groups}<footer class="okt-rel-pop__foot">${hasLocal ? '<button type="button" data-action="pin">Resaltar en el tablero</button>' : ''}<button type="button" data-action="open-self">Abrir tarea</button></footer>`;
    swallowCardEvents(pop);
    pop.addEventListener('click', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-task], [data-action]');
      if (!el || !popFor) return;
      if (el.dataset.task) openTask(el.dataset.task, el.dataset.board);
      else if (el.dataset.action === 'pin') pin(popFor);
      else if (el.dataset.action === 'open-self') openTask(popFor);
    });
    pop.addEventListener('mouseenter', () => !pinned && setActive(taskId));
    document.body.appendChild(pop);

    const rect = anchor.getBoundingClientRect();
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    document.addEventListener('mousedown', onOutside, true);
    pop.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  };

  // ── Card badges ──────────────────────────────────────────────────────────

  const renderBadge = (card: HTMLElement, taskId: string, columns: string[]): void => {
    let badge = card.querySelector<HTMLButtonElement>(BADGE_SELECTOR);
    const column = columnOfCard(card, columns) ?? '';
    const s = options.skipColumns.has(column.toLowerCase()) ? null : summarize(taskId, columns);
    if (!s) {
      removeCardBadge(badge);
      return;
    }
    const total = s.list.length;
    const lines = [`${s.done} de ${total} relacionadas terminadas`];
    for (const kind of KIND_ORDER) {
      const items = s.list.filter((r) => r.kind === kind);
      if (!items.length) continue;
      lines.push('', `${KIND_LABEL[kind]}:`);
      for (const r of items) {
        const where = whereText(r, columns);
        lines.push(`${isDoneColumn(columnOf(r, columns)) ? '✓' : '·'} ${r.name}${where ? ` (${where})` : ''}`);
      }
    }
    lines.push('', 'Clic para ver la lista');
    const title = lines.join('\n');
    const state = s.waiting.length ? 'waiting' : s.done === total ? 'done' : 'open';
    const view = JSON.stringify([s.done, total, s.waiting.length, s.blocking.length, state, title]);
    if (badge?.dataset.view === view) return;

    if (!badge) {
      badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'okt-rel';
      badge.setAttribute('data-okt', 'task-relations');
      swallowCardEvents(badge);
      const el = badge;
      el.addEventListener('click', () => {
        const id = el.dataset.task ?? '';
        if (popFor === id) closePop();
        else openPop(id, el);
      });
      if (options.hoverHighlight) {
        const enter = () => !pinned && setActive(el.dataset.task ?? null);
        // Short grace: pausing Modo foco can shift the board for a frame.
        const leave = () =>
          window.setTimeout(() => {
            if (pinned || pop || active !== el.dataset.task) return;
            if (!el.matches(':hover, :focus-visible')) setActive(null);
          }, 120);
        el.addEventListener('mouseenter', enter);
        el.addEventListener('mouseleave', leave);
        el.addEventListener('focus', enter);
        el.addEventListener('blur', leave);
      }
      cardBadgeRow(card).appendChild(badge);
    }
    badge.dataset.task = taskId;
    badge.dataset.view = view;
    badge.setAttribute(STATE_ATTR, state);
    badge.title = title;
    badge.setAttribute('aria-label', `Relaciones: ${s.done} de ${total} terminadas${s.waiting.length ? `, espera a ${s.waiting.length}` : ''}${s.blocking.length ? `, bloquea ${s.blocking.length}` : ''}`);
    badge.innerHTML = `<span class="okt-rel__main">${LINK_ICON}${s.done}/${total}</span>${s.waiting.length ? `<span class="okt-rel__flag" data-kind="dependsOn">${WAIT_ICON}Espera ${s.waiting.length}</span>` : ''}${s.blocking.length ? `<span class="okt-rel__flag" data-kind="requiredBy">Bloquea ${s.blocking.length}</span>` : ''}`;
  };

  function onCards(): void {
    const columns = getColumnNames();
    const wanted: string[] = [];
    for (const card of document.querySelectorAll<HTMLElement>(CARD_SELECTOR)) {
      const id = card.dataset.taskid ?? '';
      const column = (columnOfCard(card, columns) ?? '').toLowerCase();
      if (card.querySelector('.task-relationsIcon')) {
        if (!options.skipColumns.has(column)) wanted.push(id);
      } else if (store.get(id)?.length) {
        store.clear(id);
      }
      renderBadge(card, id, columns);
    }
    store.request(wanted);
    if (active) applyHighlight();
    if (pinned) renderBar();
  }

  // ── Open task ────────────────────────────────────────────────────────────

  const decorateSection = (section: HTMLElement): void => {
    const wrapper = section.closest<HTMLElement>('.taskDetails-wrapper') ?? document;
    const taskId = scrapeTaskContext(wrapper).taskId;
    if (!taskId) return;

    // React to the list KanbanFlow shows: a relation added or removed here
    // also changes the other task, so both get reloaded.
    // Only the list view names the tasks; skip it while it is still loading
    // (fewer rows than the count in the header).
    const listView = section.querySelector('.taskDetails-relationList');
    const domIds = [...section.querySelectorAll('.taskDetails-relation a[href]')]
      .map((a) => linkTaskId(a.getAttribute('href')))
      .filter((id): id is string => Boolean(id));
    const count = Number(
      section.querySelector('.taskDetails-sectionHeaderSecondaryText')?.textContent?.trim() || '0',
    );
    const settled = Boolean(listView) && domIds.length === count;
    const domKey = [...new Set(domIds)].sort().join(',');
    const list = store.get(taskId);
    const storeKey = list ? [...new Set(list.map((r) => r.taskId))].sort().join(',') : null;
    if (settled && storeKey !== domKey && seenLists.get(taskId) !== domKey) {
      const before = new Set(seenLists.get(taskId)?.split(',') ?? storeKey?.split(',') ?? []);
      seenLists.set(taskId, domKey);
      store.request([taskId], true);
      const changed = [...new Set([...before, ...domIds])].filter(
        (id) => id && before.has(id) !== domIds.includes(id) && cardOf(id),
      );
      if (changed.length) store.request(changed, true);
    } else {
      if (settled) seenLists.set(taskId, domKey);
      store.request([taskId]);
    }

    const columns = getColumnNames();
    const s = summarize(taskId, columns);
    const header = section.querySelector<HTMLElement>('.taskDetails-sectionHeader');
    let info = header?.querySelector<HTMLElement>(':scope > .okt-rel-summary') ?? null;
    if (!s || !header) {
      info?.remove();
      section.querySelectorAll('.okt-rel-chip').forEach((el) => el.remove());
      cleanBoardView(section);
      section.removeAttribute(HIDE_DONE_ATTR);
      return;
    }

    const pct = Math.round((s.done / s.list.length) * 100);
    const hasLocal = s.list.some((r) => isLocal(r) && cardOf(r.taskId));
    const hideDone = readHideDone();
    if (section.hasAttribute(HIDE_DONE_ATTR) !== (hideDone && s.done > 0)) {
      section.toggleAttribute(HIDE_DONE_ATTR, hideDone && s.done > 0);
    }
    const view = JSON.stringify([s.done, s.list.length, s.waiting.length, s.blocking.length, hasLocal, hideDone]);
    if (!info) {
      info = document.createElement('span');
      info.className = 'okt-rel-summary';
      info.setAttribute('data-okt', 'task-relations');
      info.addEventListener('click', (e) => {
        const action = (e.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
        if (action === 'hide-done') {
          writeHideDone(!readHideDone());
          rescan(onSections);
          return;
        }
        if (action !== 'pin' || !info?.dataset.task) return;
        const id = info.dataset.task;
        document.querySelector<HTMLElement>('.taskDetails-close')?.click();
        window.setTimeout(() => pin(id), 150);
      });
      const anchor = header.querySelector('.taskDetails-relationsChangeView');
      header.insertBefore(info, anchor);
    }
    info.dataset.task = taskId;
    if (info.dataset.view !== view) {
      info.dataset.view = view;
      info.innerHTML = `<span class="okt-rel-progress" title="${s.done} de ${s.list.length} relacionadas terminadas"><span class="okt-rel-progress__bar"><i style="width:${pct}%"></i></span>${s.done}/${s.list.length} terminadas</span>${s.waiting.length ? `<span class="okt-rel__flag" data-kind="dependsOn">${WAIT_ICON}Espera ${s.waiting.length}</span>` : ''}${s.blocking.length ? `<span class="okt-rel__flag" data-kind="requiredBy">Bloquea ${s.blocking.length}</span>` : ''}${s.done ? `<button type="button" class="okt-rel-summary__pin" data-action="hide-done" aria-pressed="${hideDone}" title="${hideDone ? 'Mostrar' : 'Ocultar'} las relacionadas terminadas (lista y vista de tablero)">${hideDone ? `Mostrar terminadas (${s.done})` : 'Ocultar terminadas'}</button>` : ''}${hasLocal ? `<button type="button" class="okt-rel-summary__pin" data-action="pin" title="Cierra la tarea y resalta sus relaciones en el tablero">${LINK_ICON}Resaltar en el tablero</button>` : ''}`;
    }

    const byId = new Map(s.list.map((r) => [r.taskId, r]));
    for (const li of section.querySelectorAll<HTMLElement>('.taskDetails-relation')) {
      const id = linkTaskId(li.querySelector('a[href]')?.getAttribute('href') ?? null);
      const r = id ? byId.get(id) : undefined;
      const text = li.querySelector<HTMLElement>('.taskDetails-relationTextContent') ?? li;
      let chip = text.querySelector<HTMLElement>(':scope > .okt-rel-chip');
      if (!r) {
        chip?.remove();
        li.removeAttribute(STATE_ATTR);
        continue;
      }
      const done = isDoneColumn(columnOf(r, columns));
      const state = done
        ? 'done'
        : r.kind === 'dependsOn' && !s.selfDone
          ? 'waiting'
          : r.kind === 'requiredBy' && !s.selfDone
            ? 'blocked'
            : 'open';
      const label =
        state === 'done'
          ? `${CHECK_ICON}Terminada`
          : state === 'waiting'
            ? `${WAIT_ICON}Pendiente`
            : state === 'blocked'
              ? 'Espera a esta'
              : '';
      if (li.getAttribute(STATE_ATTR) !== state) li.setAttribute(STATE_ATTR, state);
      if (!label) {
        chip?.remove();
        continue;
      }
      if (!chip) {
        chip = document.createElement('span');
        chip.className = 'okt-rel-chip';
        chip.setAttribute('data-okt', 'task-relations');
        text.appendChild(chip);
      }
      if (chip.dataset.state !== state) {
        chip.dataset.state = state;
        chip.innerHTML = label;
      }
    }

    decorateBoardView(section, {
      relations: s.list,
      selfDone: s.selfDone,
      isDone: isDoneColumn,
      cardOf: (id) => {
        const r = byId.get(id);
        return r && !isLocal(r) ? null : cardOf(id);
      },
      memberNames,
    });
  };

  function onSections(sections: HTMLElement[]): void {
    for (const section of sections) decorateSection(section);
  }

  // ── Wiring ───────────────────────────────────────────────────────────────

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (pop) closePop();
    else if (pinned && !document.querySelector('.taskDetails-wrapper')) unpin();
  };
  document.addEventListener('keydown', onKey);

  const offChange = store.onChange(() => {
    rescan(onCards);
    rescan(onSections);
  });
  const unwatchCards = watchElements(CARD_SELECTOR, onCards);
  const unwatchSections = watchElements(SECTION_SELECTOR, onSections);
  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') rescan(onCards);
  }, REFRESH_MS);
  // This tab now does the refreshes (focused): catch up on stale lists.
  const offPolling = onPollingTab(() => rescan(onCards));

  return () => {
    window.clearInterval(interval);
    offPolling();
    document.removeEventListener('keydown', onKey);
    offChange();
    unwatchCards();
    unwatchSections();
    store.dispose();
    closePop();
    unpin();
    removeStyle();
    document.documentElement.removeAttribute(FOCUS_PAUSE_ATTR);
    document.querySelectorAll('.okt-rel').forEach(removeCardBadge);
    document.querySelectorAll('.okt-rel-summary, .okt-rel-chip').forEach((el) => el.remove());
    cleanBoardView();
    document.querySelectorAll(`[${HIDE_DONE_ATTR}]`).forEach((el) => el.removeAttribute(HIDE_DONE_ATTR));
    document.querySelectorAll(`[${STATE_ATTR}]`).forEach((el) => el.removeAttribute(STATE_ATTR));
  };
}
