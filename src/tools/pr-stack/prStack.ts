import { getBoardData, getColumnNames, getCardColumnIndex } from '@/src/inject/boardData';
import {
  cardBadgeRow,
  mountStyle,
  removeCardBadge,
  rescan,
  swallowCardEvents,
  watchElements,
} from '@/src/inject/domWatcher';
import { collectLinkedPrs, requestPrStatuses, type LinkedPr } from '@/src/tools/pr-status/linked';
import { prKey, type PrStatus } from '@/src/tools/pr-status/types';
import { isPollingTab, onPollingTab } from '@/src/inject/pollingTab';
import css from './prStack.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const STACK_SELECTOR = ':scope > .okt-stack';
const CHILD_BADGE_SELECTOR = ':scope > .okt-card-badges > .okt-stack-child';
const HIDDEN_ATTR = 'data-okt-stack-hidden';
const SHOWN_ATTR = 'data-okt-stack-shown';
const REFRESH_MS = 5 * 60_000;

export type PrStackOptions = {
  /** Custom field holding the PR link (any field with a PR URL as fallback). */
  fieldName: string;
  /** Column names (lower case) whose tasks are left out. */
  excludeColumns: Set<string>;
};

type PrInfo = {
  pr: LinkedPr;
  state: 'open' | 'draft' | 'merged' | 'closed';
  title: string;
  base: string;
  head: string;
};

type Member = { id: string; depth: number };

const STACK_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1.5 3.25a2.25 2.25 0 1 1 3 2.12v5.26a2.25 2.25 0 1 1-1.5 0V5.37a2.25 2.25 0 0 1-1.5-2.12Zm5.68-.53L9.06.84a.25.25 0 0 1 .44.18V2.5h1.25A2.25 2.25 0 0 1 13 4.75v5.88a2.25 2.25 0 1 1-1.5 0V4.75a.75.75 0 0 0-.75-.75H9.5v1.48a.25.25 0 0 1-.44.17L7.18 3.78a.75.75 0 0 1 0-1.06ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z"/></svg>`;
const CHEVRON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="m6 4 4 4-4 4"/></svg>`;

const STATE_LABEL: Record<PrInfo['state'], string> = {
  open: 'abierta',
  draft: 'borrador',
  merged: 'mergeada',
  closed: 'cerrada',
};

function toInfo(pr: LinkedPr, status: PrStatus | undefined): PrInfo | null {
  if (!status || 'error' in status || !status.base || !status.head) return null;
  return {
    pr,
    state:
      status.state === 'MERGED'
        ? 'merged'
        : status.state === 'CLOSED'
          ? 'closed'
          : status.draft
            ? 'draft'
            : 'open',
    title: status.title,
    base: status.base,
    head: status.head,
  };
}

const branchKey = (pr: LinkedPr, branch: string): string =>
  `${pr.owner}/${pr.repo}:${branch}`.toLowerCase();

const cardOf = (taskId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`.task[data-taskid="${CSS.escape(taskId)}"]`);

const taskName = (card: HTMLElement | null): string =>
  (card?.querySelector('.task-name')?.textContent ?? '').trim();

function openTask(taskId: string): void {
  const card = cardOf(taskId);
  (card?.querySelector<HTMLElement>('.task-name') ?? card)?.click();
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/**
 * Groups the tasks whose GitHub PRs are stacked (a PR whose base branch is
 * another task's PR branch is its child). The top task of each stack lists
 * its child PRs; the children in the same list (column and swimlane) are
 * hidden behind it until the stack is expanded. Children elsewhere on the
 * board keep their card and get a "↳ #parent" badge.
 */
export function mountPrStack(options: PrStackOptions): () => void {
  const removeStyle = mountStyle('pr-stack-style', css);
  const linked = collectLinkedPrs(options.fieldName);
  const infos = new Map<string, PrInfo>();
  /** child taskId → parent taskId */
  const parentOf = new Map<string, string>();
  /** parent taskId → child taskIds */
  const childrenOf = new Map<string, string[]>();
  /** Roots whose hidden children are shown. */
  const expanded = new Set<string>();
  let disposed = false;

  const columnIdToName = new Map(
    (getBoardData()?.columns ?? []).map((c) => [c.id, c.name.toLowerCase()]),
  );

  const rootOf = (taskId: string): string => {
    const seen = new Set<string>([taskId]);
    let current = taskId;
    for (;;) {
      const parent = parentOf.get(current);
      if (!parent || seen.has(parent)) return current;
      seen.add(parent);
      current = parent;
    }
  };

  const membersOf = (root: string): Member[] => {
    const out: Member[] = [];
    const seen = new Set<string>([root]);
    const walk = (id: string, depth: number): void => {
      for (const child of childrenOf.get(id) ?? []) {
        if (seen.has(child)) continue;
        seen.add(child);
        out.push({ id: child, depth });
        walk(child, depth + 1);
      }
    };
    walk(root, 1);
    return out;
  };

  const rebuild = (): void => {
    parentOf.clear();
    childrenOf.clear();
    /** branch → tasks whose PR uses it as head */
    const byHead = new Map<string, string[]>();
    for (const [taskId, info] of infos) {
      const key = branchKey(info.pr, info.head);
      byHead.set(key, [...(byHead.get(key) ?? []), taskId]);
    }
    for (const [taskId, info] of infos) {
      const parent = (byHead.get(branchKey(info.pr, info.base)) ?? []).find(
        (id) => id !== taskId && prKey(infos.get(id)!.pr) !== prKey(info.pr),
      );
      if (!parent) continue;
      parentOf.set(taskId, parent);
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), taskId]);
    }
    for (const list of childrenOf.values()) {
      list.sort((a, b) => infos.get(a)!.pr.number - infos.get(b)!.pr.number);
    }
  };

  const load = async (): Promise<void> => {
    const wanted = [...linked].filter(([taskId]) => {
      const columnId = getBoardData()?.tasks.get(taskId)?.columnId ?? '';
      return !options.excludeColumns.has(columnIdToName.get(columnId) ?? '');
    });
    if (!wanted.length) return;
    try {
      const statuses = await requestPrStatuses(wanted.map(([, pr]) => pr));
      if (disposed) return;
      infos.clear();
      for (const [taskId, pr] of wanted) {
        const info = toInfo(pr, statuses[prKey(pr)]);
        if (info) infos.set(taskId, info);
      }
      rebuild();
      rescan(onCards);
    } catch (err) {
      console.warn('[OpoKanbanTools] PRs apiladas:', err);
    }
  };

  /** A child hides behind its root when both sit visible in the same list. */
  const isHidden = (taskId: string, card: HTMLElement): boolean => {
    const root = rootOf(taskId);
    if (root === taskId || expanded.has(root)) return false;
    const rootCard = cardOf(root);
    if (!rootCard || rootCard.classList.contains('task--hiddenByFilter')) return false;
    return Boolean(card.parentElement) && rootCard.parentElement === card.parentElement;
  };

  const renderStack = (card: HTMLElement, root: string, columns: string[]): void => {
    const members = membersOf(root);
    let block = card.querySelector<HTMLElement>(STACK_SELECTOR);
    if (!members.length) {
      block?.remove();
      return;
    }

    const rootColumn = getCardColumnIndex(card);
    const items = members.map(({ id, depth }) => {
      const memberCard = cardOf(id);
      const info = infos.get(id)!;
      const column = memberCard ? getCardColumnIndex(memberCard) : -1;
      const hidden = Boolean(memberCard?.hasAttribute(HIDDEN_ATTR));
      return { id, depth, info, name: taskName(memberCard), column, hidden };
    });
    const hiddenCount = items.filter((i) => i.hidden).length;
    const isOpen = expanded.has(root);
    const canToggle = hiddenCount > 0 || isOpen;

    const viewKey = JSON.stringify([
      isOpen,
      canToggle,
      items.map((i) => [i.id, i.depth, i.info.state, i.name, i.column, i.hidden]),
    ]);
    if (block?.dataset.view === viewKey) return;

    if (!block) {
      block = document.createElement('div');
      block.className = 'okt-stack';
      block.setAttribute('data-okt', 'pr-stack');
      swallowCardEvents(block);
      block.addEventListener('click', onStackClick);
      card.insertBefore(
        block,
        card.querySelector(':scope > .okt-card-badges, :scope > .okt-board-timer'),
      );
    }
    block.dataset.view = viewKey;
    block.dataset.root = root;

    const summary =
      members.length === 1 ? '1 PR apilada' : `${members.length} PRs apiladas`;
    const toggleTitle = isOpen
      ? 'Ocultar las tarjetas hijas de esta columna'
      : 'Mostrar las tarjetas hijas de esta columna';
    const head = canToggle
      ? `<button type="button" class="okt-stack__head" data-action="toggle" aria-expanded="${isOpen}" title="${toggleTitle}">${CHEVRON}${STACK_ICON}<span>${summary}</span></button>`
      : `<div class="okt-stack__head">${STACK_ICON}<span>${summary}</span></div>`;
    const rows = items
      .map((i) => {
        const where =
          i.column !== rootColumn && i.column >= 0
            ? `<span class="okt-stack__col">${escapeHtml(columns[i.column] ?? '')}</span>`
            : '';
        const title = `PR #${i.info.pr.number} (${STATE_LABEL[i.info.state]}) · ${i.info.head} → ${i.info.base}${i.info.title ? `\n«${i.info.title}»` : ''}\nClic para abrir la tarea`;
        return `<li><button type="button" class="okt-stack__item" data-action="open" data-task="${escapeHtml(i.id)}" style="--okt-depth:${i.depth - 1}" title="${escapeHtml(title)}"><span class="okt-stack__dot" data-state="${i.info.state}"></span><span class="okt-stack__num">#${i.info.pr.number}</span><span class="okt-stack__name">${escapeHtml(i.name || i.info.title)}</span>${where}</button></li>`;
      })
      .join('');
    block.innerHTML = `${head}<ul class="okt-stack__list">${rows}</ul>`;
  };

  const renderChildBadge = (card: HTMLElement, taskId: string): void => {
    let badge = card.querySelector<HTMLButtonElement>(CHILD_BADGE_SELECTOR);
    const parent = parentOf.get(taskId);
    const parentInfo = parent ? infos.get(parent) : undefined;
    if (!parent || !parentInfo) {
      removeCardBadge(badge);
      return;
    }
    if (!badge) {
      badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'okt-stack-child';
      badge.setAttribute('data-okt', 'pr-stack');
      swallowCardEvents(badge);
      badge.addEventListener('click', () => {
        if (badge?.dataset.parent) openTask(badge.dataset.parent);
      });
      cardBadgeRow(card).appendChild(badge);
    }
    const parentName = taskName(cardOf(parent));
    const title = `PR apilada sobre #${parentInfo.pr.number}${parentName ? ` «${parentName}»` : ''}\nClic para abrir la tarea padre`;
    if (badge.dataset.parent !== parent) {
      badge.dataset.parent = parent;
      badge.innerHTML = `<span aria-hidden="true">↳</span>#${parentInfo.pr.number}`;
    }
    if (badge.title !== title) {
      badge.title = title;
      badge.setAttribute('aria-label', title.replace('\n', '. '));
    }
  };

  function onCards(): void {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(CARD_SELECTOR));
    // Hide first: the stack blocks report which children are hidden.
    for (const card of cards) {
      const id = card.dataset.taskid ?? '';
      const hidden = parentOf.has(id) && isHidden(id, card);
      if (card.hasAttribute(HIDDEN_ATTR) !== hidden) card.toggleAttribute(HIDDEN_ATTR, hidden);
      const shown = parentOf.has(id) && expanded.has(rootOf(id)) && !hidden;
      if (card.hasAttribute(SHOWN_ATTR) !== shown) card.toggleAttribute(SHOWN_ATTR, shown);
    }
    const columns = getColumnNames();
    for (const card of cards) {
      const id = card.dataset.taskid ?? '';
      if (childrenOf.has(id) && !parentOf.has(id)) renderStack(card, id, columns);
      else card.querySelector(STACK_SELECTOR)?.remove();
      renderChildBadge(card, id);
    }
  }

  function onStackClick(e: MouseEvent): void {
    const target = (e.target as Element | null)?.closest<HTMLElement>('[data-action]');
    const block = target?.closest<HTMLElement>('.okt-stack');
    const root = block?.dataset.root;
    if (!target || !root) return;
    e.preventDefault();
    if (target.dataset.action === 'toggle') {
      if (expanded.has(root)) expanded.delete(root);
      else expanded.add(root);
      onCards();
    } else if (target.dataset.action === 'open' && target.dataset.task) {
      openTask(target.dataset.task);
    }
  }

  const unwatch = watchElements(CARD_SELECTOR, onCards);
  void load();
  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible' && isPollingTab()) void load();
  }, REFRESH_MS);
  const offPolling = onPollingTab(() => void load());

  return () => {
    disposed = true;
    offPolling();
    window.clearInterval(interval);
    unwatch();
    removeStyle();
    document.querySelectorAll('.okt-stack').forEach((el) => el.remove());
    document.querySelectorAll('.okt-stack-child').forEach(removeCardBadge);
    document
      .querySelectorAll(`[${HIDDEN_ATTR}], [${SHOWN_ATTR}]`)
      .forEach((el) => {
        el.removeAttribute(HIDDEN_ATTR);
        el.removeAttribute(SHOWN_ATTR);
      });
  };
}
