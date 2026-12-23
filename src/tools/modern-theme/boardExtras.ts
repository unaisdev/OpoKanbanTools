import { watchElements } from '@/src/inject/domWatcher';
import { THEME_MODES, normalizeName, type ThemeMode, type ThemeOptions } from './options';
import { columnCss, type ColumnInfo } from './state';

/**
 * Board-side parts of the theme that need the live DOM: per-column and
 * per-swimlane colors, done columns, the light / dark and presentation
 * buttons in the board header, and presentation mode itself.
 */

export type BoardExtrasHooks = {
  /** Mode chosen in Options (or by the header button). */
  optionMode: () => ThemeMode;
  /** Saves and applies the next mode (header button). */
  setMode: (mode: ThemeMode) => void;
};

const HEADER_SELECTOR = '.boardHeader-shortcutIcons';
const LANE_ATTR = 'data-okt-lane';
const PRESENT_ATTR = 'data-okt-present';

/** Order of the header button: Sistema → Claro → Oscuro → Sistema. */
const NEXT_MODE: Record<ThemeMode, ThemeMode> = {
  auto: 'light',
  light: 'dark',
  dark: 'auto',
  schedule: 'light',
};

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const MODE_ICON: Record<ThemeMode, string> = {
  auto: svg('<circle cx="12" cy="12" r="8"/><path d="M12 4v16" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>'),
  dark: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>'),
  schedule: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>'),
};

const PRESENT_ICON = svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>');

const modeLabel = (mode: ThemeMode) => THEME_MODES.find((m) => m.value === mode)?.label.split(' (')[0] ?? mode;

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

export function mountBoardExtras(options: ThemeOptions, hooks: BoardExtrasHooks): () => void {
  const root = document.documentElement;
  const cleanups: Array<() => void> = [];

  // ── Columns: colors and done columns (generated CSS by column id) ────────
  if (options.columnColors.size || options.doneColumns.size) {
    const style = document.createElement('style');
    style.setAttribute('data-okt', 'modern-theme-columns');
    (document.head || root).appendChild(style);
    const update = () => {
      const columns: ColumnInfo[] = [];
      for (const th of document.querySelectorAll<HTMLElement>('th.columnHeader[data-columnid]')) {
        const name = th.querySelector('.columnHeader-name')?.textContent?.trim() ?? '';
        if (th.dataset.columnid && name) columns.push({ id: th.dataset.columnid, name });
      }
      const css = columnCss(options, columns);
      if (style.textContent !== css) style.textContent = css;
    };
    cleanups.push(watchElements('th.columnHeader', update), () => style.remove());
  }

  // ── Swimlanes: color bar, name and a light tint on the row ───────────────
  if (options.laneColors.size) {
    const decorate = (headers: HTMLElement[]) => {
      for (const th of headers) {
        const row = th.parentElement;
        if (!row) continue;
        const name = th.querySelector('.board-swimlane-name')?.textContent?.trim() ?? '';
        const color = options.laneColors.get(normalizeName(name)) ?? null;
        if (color) {
          if (row.style.getPropertyValue('--okt-lane') !== color) row.style.setProperty('--okt-lane', color);
          if (!row.hasAttribute(LANE_ATTR)) row.setAttribute(LANE_ATTR, '');
        } else if (row.hasAttribute(LANE_ATTR)) {
          row.removeAttribute(LANE_ATTR);
          row.style.removeProperty('--okt-lane');
        }
      }
    };
    cleanups.push(watchElements('th.board-swimlane-header', decorate), () => {
      document.querySelectorAll<HTMLElement>(`[${LANE_ATTR}]`).forEach((row) => {
        row.removeAttribute(LANE_ATTR);
        row.style.removeProperty('--okt-lane');
      });
    });
  }

  // ── Presentation mode ────────────────────────────────────────────────────
  let pill: HTMLButtonElement | null = null;
  const presenting = () => root.hasAttribute(PRESENT_ATTR);
  const syncPresentButtons = () => {
    document.querySelectorAll<HTMLButtonElement>('.okt-theme-btn[data-action="present"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(presenting()));
    });
  };
  const setPresenting = (on: boolean) => {
    root.toggleAttribute(PRESENT_ATTR, on);
    if (on && !pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'okt-present-pill';
      pill.setAttribute('data-okt', 'modern-theme');
      pill.textContent = 'Modo presentación · Esc para salir';
      pill.addEventListener('click', () => setPresenting(false));
      document.body.appendChild(pill);
    } else if (!on) {
      pill?.remove();
      pill = null;
    }
    syncPresentButtons();
  };
  if (options.presentation) {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyP' && e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && !isEditable(e.target)) {
        e.preventDefault();
        setPresenting(!presenting());
      } else if (e.key === 'Escape' && presenting() && !document.querySelector('.taskDetails-wrapper')) {
        setPresenting(false);
      }
    };
    document.addEventListener('keydown', onKey);
    cleanups.push(() => {
      document.removeEventListener('keydown', onKey);
      setPresenting(false);
    });
  }

  // ── Header buttons ───────────────────────────────────────────────────────
  if (options.quickToggle || options.presentation) {
    const syncModeButtons = () => {
      const mode = hooks.optionMode();
      const next = NEXT_MODE[mode];
      document.querySelectorAll<HTMLButtonElement>('.okt-theme-btn[data-action="mode"]').forEach((btn) => {
        const title = `Tema: ${modeLabel(mode)}. Clic: ${modeLabel(next)}`;
        if (btn.dataset.mode !== mode) {
          btn.dataset.mode = mode;
          btn.innerHTML = MODE_ICON[mode];
        }
        btn.title = title;
        btn.setAttribute('aria-label', title);
      });
    };
    const button = (action: 'mode' | 'present'): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'boardHeader-shortcut okt-theme-btn';
      btn.dataset.action = action;
      btn.setAttribute('data-okt', 'modern-theme');
      if (action === 'present') {
        btn.innerHTML = PRESENT_ICON;
        btn.title = 'Modo presentación (Alt+Mayús+P)';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', String(presenting()));
      }
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (action === 'present') setPresenting(!presenting());
        else {
          hooks.setMode(NEXT_MODE[hooks.optionMode()]);
          syncModeButtons();
        }
      });
      return btn;
    };
    const ensure = (containers: HTMLElement[]) => {
      for (const container of containers) {
        if (options.quickToggle && !container.querySelector(':scope > .okt-theme-btn[data-action="mode"]')) {
          container.appendChild(button('mode'));
        }
        if (options.presentation && !container.querySelector(':scope > .okt-theme-btn[data-action="present"]')) {
          container.appendChild(button('present'));
        }
      }
      syncModeButtons();
    };
    cleanups.push(watchElements(HEADER_SELECTOR, ensure), () => {
      document.querySelectorAll('.okt-theme-btn').forEach((el) => el.remove());
    });
  }

  return () => {
    for (const cleanup of cleanups.reverse()) cleanup();
  };
}
