import { getBoardData, getCurrentUserId } from '@/src/inject/boardData';
import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import css from './focusMode.css?inline';

const CARD_SELECTOR = '.task[data-taskid]';
const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const STORAGE_KEY = 'okt-focus-mode';
const MINE_ATTR = 'data-okt-mine';
const ROOT_ATTR = 'data-okt-focus';

export type FocusModeOptions = {
  /** `dim` fades other cards; `hide` removes them from view. */
  style: 'dim' | 'hide';
  /** Cards without any assignee also count as mine. */
  includeUnassigned: boolean;
};

const FOCUS_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M3 8V5a2 2 0 0 1 2-2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/></svg>`;

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStored(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the toggle still works for this page view.
  }
}

/**
 * "Modo foco": a header toggle that dims (or hides) every card not assigned
 * to the current user. Mine = the card shows the user's avatar (photo
 * `avatarimg_<userId>_…`, or initials avatar titled with their name).
 */
export function mountFocusMode(options: FocusModeOptions): () => void {
  const removeStyle = mountStyle('focus-mode-style', css);
  const root = document.documentElement;
  let on = readStored();

  const userId = getCurrentUserId();
  const fullName = userId
    ? (getBoardData()?.users.get(userId)?.fullName ?? '').trim()
    : '';

  /** Avatar (or its timer image) shows the current user. */
  const showsMe = (el: HTMLElement): boolean =>
    Boolean(
      (userId && el.className.includes(`avatarimg_${userId}_`)) ||
        (fullName && el.title.trim() === fullName),
    );

  const isMine = (card: HTMLElement): boolean => {
    const avatars = card.querySelectorAll<HTMLElement>('.task-avatar');
    let assigned = false;
    for (const avatar of avatars) {
      if (avatar.classList.contains('task-timerAvatar')) {
        // While a timer runs, KanbanFlow swaps the member avatars for one
        // timer avatar whose picture is a child `.task-timerAvatarImage`.
        const image = avatar.querySelector<HTMLElement>(
          '.task-timerAvatarImage',
        );
        if (showsMe(avatar) || (image && showsMe(image))) return true;
        continue;
      }
      assigned = true;
      if (showsMe(avatar)) return true;
    }
    if (assigned) return false;
    // No member avatar on the card: either really unassigned, or hidden by
    // the timer avatar. Fall back to the members from the page snapshot.
    const members =
      getBoardData()?.tasks.get(card.dataset.taskid ?? '')?.memberIds ?? [];
    if (members.length) return Boolean(userId && members.includes(userId));
    return options.includeUnassigned;
  };

  const decorateCard = (card: HTMLElement): void => {
    const mine = isMine(card);
    if (card.hasAttribute(MINE_ATTR) !== mine) {
      card.toggleAttribute(MINE_ATTR, mine);
    }
  };

  const apply = (): void => {
    if (on) root.setAttribute(ROOT_ATTR, options.style);
    else root.removeAttribute(ROOT_ATTR);
    document
      .querySelectorAll<HTMLButtonElement>('.okt-focus-toggle')
      .forEach(syncButton);
  };

  const syncButton = (btn: HTMLButtonElement): void => {
    const label = on
      ? 'Modo foco activo: solo tus tareas. Pulsa para ver todas.'
      : 'Modo foco: resaltar solo mis tareas';
    btn.setAttribute('aria-pressed', String(on));
    if (btn.title !== label) btn.title = label;
  };

  const ensureButton = (container: HTMLElement): void => {
    if (container.querySelector(':scope > .okt-focus-toggle')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'boardHeader-shortcut okt-focus-toggle';
    btn.setAttribute('data-okt', 'focus-mode');
    btn.innerHTML = FOCUS_ICON;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      on = !on;
      writeStored(on);
      apply();
    });
    syncButton(btn);
    container.appendChild(btn);
  };

  const unwatchCards = watchElements(CARD_SELECTOR, (cards) =>
    cards.forEach(decorateCard),
  );
  const unwatchHeader = watchElements(HEADER_SELECTOR, (els) =>
    els.forEach(ensureButton),
  );
  // Other tabs on the same board stay in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    on = e.newValue === '1';
    apply();
  };
  window.addEventListener('storage', onStorage);
  apply();

  return () => {
    window.removeEventListener('storage', onStorage);
    unwatchCards();
    unwatchHeader();
    removeStyle();
    root.removeAttribute(ROOT_ATTR);
    document.querySelectorAll('.okt-focus-toggle').forEach((el) => el.remove());
    document
      .querySelectorAll(`[${MINE_ATTR}]`)
      .forEach((el) => el.removeAttribute(MINE_ATTR));
  };
}
