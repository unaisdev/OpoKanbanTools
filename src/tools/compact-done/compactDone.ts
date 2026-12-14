import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './compactDone.css?inline';

const LIST_SELECTOR = '.taskList';
const GROUP_SELECTOR = ':scope > .task-group:not(.task-group--hiddenByFilter)';
const COLLAPSED_ATTR = 'data-okt-collapsed';

export type CompactDoneOptions = {
  /** Date groups ("Today", "Yesterday"…) kept open in each column. */
  openGroups: number;
};

function groupName(group: HTMLElement): string {
  const label = group.querySelector(':scope > .task-groupLabel');
  const text = Array.from(label?.childNodes ?? [])
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();
  return text || (label?.textContent ?? '').trim();
}

/**
 * Collapses the older date groups of columns grouped by date (usually Done):
 * only the newest N groups stay open; the rest show just their label with a
 * task count, and expand / collapse on click (remembered while the page is open).
 */
export function mountCompactDone({ openGroups }: CompactDoneOptions): () => void {
  const removeStyle = mountStyle('compact-done-style', css);
  /** Manual choices by group name: true = open, false = collapsed. */
  const overrides = new Map<string, boolean>();

  const decorateList = (list: HTMLElement): void => {
    const groups = Array.from(list.querySelectorAll<HTMLElement>(GROUP_SELECTOR));
    groups.forEach((group, i) => {
      const name = groupName(group);
      const label = group.querySelector<HTMLElement>(':scope > .task-groupLabel');
      if (!label) return;

      const count = group.querySelectorAll(
        ':scope > .task:not(.task--hiddenByFilter)',
      ).length;
      const collapsed = !(overrides.get(name) ?? i < openGroups);

      if (group.hasAttribute(COLLAPSED_ATTR) !== collapsed) {
        group.toggleAttribute(COLLAPSED_ATTR, collapsed);
      }
      if (!label.hasAttribute('data-okt-group-toggle')) {
        label.setAttribute('data-okt-group-toggle', '');
        label.setAttribute('role', 'button');
        label.tabIndex = 0;
      }
      label.setAttribute('aria-expanded', String(!collapsed));

      let badge = label.querySelector<HTMLElement>(':scope > .okt-group-count');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'okt-group-count';
        badge.setAttribute('data-okt', 'compact-done');
        label.appendChild(badge);
      }
      const text = String(count);
      if (badge.textContent !== text) badge.textContent = text;
    });
  };

  const onLists = (lists: HTMLElement[]) => {
    for (const list of lists) {
      if (list.querySelector(':scope > .task-group')) decorateList(list);
    }
  };

  const toggle = (label: HTMLElement): void => {
    const group = label.closest<HTMLElement>('.task-group');
    const list = group?.parentElement;
    if (!group || !list) return;
    overrides.set(groupName(group), group.hasAttribute(COLLAPSED_ATTR));
    decorateList(list);
  };

  const onClick = (e: MouseEvent) => {
    const label = (e.target as Element | null)?.closest<HTMLElement>(
      '.task-groupLabel[data-okt-group-toggle]',
    );
    if (!label) return;
    e.preventDefault();
    toggle(label);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const label = (e.target as Element | null)?.closest<HTMLElement>(
      '.task-groupLabel[data-okt-group-toggle]',
    );
    if (!label) return;
    e.preventDefault();
    toggle(label);
  };

  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  const unwatch = watchElements(LIST_SELECTOR, onLists);

  return () => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    unwatch();
    removeStyle();
    document.querySelectorAll('.okt-group-count').forEach((el) => el.remove());
    document
      .querySelectorAll(`[${COLLAPSED_ATTR}]`)
      .forEach((el) => el.removeAttribute(COLLAPSED_ATTR));
    document
      .querySelectorAll<HTMLElement>('[data-okt-group-toggle]')
      .forEach((el) => {
        el.removeAttribute('data-okt-group-toggle');
        el.removeAttribute('role');
        el.removeAttribute('aria-expanded');
        el.removeAttribute('tabindex');
      });
  };
}
