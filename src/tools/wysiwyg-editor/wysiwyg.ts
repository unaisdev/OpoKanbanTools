import { mountStyle, watchElements } from '@/src/inject/domWatcher';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import {
  type Draft,
  draftKey,
  pruneDrafts,
  readDraft,
  removeDraft,
  timeAgo,
  writeDraft,
} from './drafts';
import { indentListItem, outdentListItem, unwrapListsFromParagraphs } from './lists';
import { htmlToMarkdown, markdownToHtml } from './markdown';
import {
  VISUAL_FOCUS_CLASS,
  avatarElement,
  hideKanbanFlowDropdowns,
  mentionUsers,
  mountMentions,
} from './mentions';
import { type MenuItem, PopupMenu, placeNear } from './menu';
import { sanitizeHtml, sanitizeHtmlString } from './sanitize';
import {
  TASK_CHECK_CLASS,
  createTaskBox,
  decorateTaskItems,
  setTextareaValue,
  syncCheckAttribute,
  taskBoxOf,
} from './tasks';
import {
  addColumn,
  addRow,
  cellBelow,
  deleteColumn,
  deleteRow,
  siblingCell,
  tableHtml,
} from './tables';
import type { Template } from './templates';
import css from './wysiwyg.css?inline';

/**
 * Visual (WYSIWYG) editing for KanbanFlow's Markdown editors (task
 * description, comments).
 *
 * KanbanFlow's editor is a `<textarea>` bound to Vue with Write / Preview
 * tabs. We add a "Visual" tab that hides the textarea and shows a
 * contenteditable panel rendered from its Markdown. Every edit is converted
 * back to Markdown and written into the textarea (native setter + `input`
 * event), so KanbanFlow's own Save / Cancel, attachments and permissions keep
 * working unchanged and the task is still stored as Markdown.
 */

const EDITOR_SELECTOR = '.taskDetails-textEditor';
const TEXTAREA_SELECTOR = 'textarea.taskDetails-textEditorInput';
/** New-comment editors wrap the textarea for @mention highlighting. */
const HIGHLIGHT_SELECTOR = '.textHighlight-container';
const TAB_CLASS = 'taskDetails-textEditorTab';
const TAB_SELECTED = 'taskDetails-textEditorTab--selected';
const ON_CLASS = 'okt-wysiwyg-on';
const MODE_KEY = 'okt-wysiwyg-mode';
const SYNC_DELAY_MS = 120;
const POLL_MS = 400;
const DRAFT_DELAY_MS = 600;

export type EditorMode = 'visual' | 'markdown';

export type WysiwygOptions = {
  /** `last` = remember the user's last choice (starts in visual). */
  defaultMode: 'last' | EditorMode;
  /** Keep unsaved text in localStorage and offer to restore it. */
  drafts: boolean;
  /** Floating format toolbar over selected text. */
  bubble: boolean;
  templates: Template[];
};

type Command = {
  id: string;
  title: string;
  icon: string;
  run: () => void;
  active?: () => boolean;
  /** Pushed to the right end of the toolbar. */
  end?: boolean;
  /** Also shown in the selection toolbar. */
  bubble?: boolean;
  /** Offered in the `/` menu (label). */
  slash?: string;
  keywords?: string;
};

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const TABLE_ICONS = {
  rowAbove: svg('<rect x="3" y="12" width="18" height="9" rx="1.5"/><path d="M3 16.5h18"/><path d="M12 3v6"/><path d="M9 6h6"/>'),
  rowBelow: svg('<rect x="3" y="3" width="18" height="9" rx="1.5"/><path d="M3 7.5h18"/><path d="M12 15v6"/><path d="M9 18h6"/>'),
  colLeft: svg('<rect x="12" y="3" width="9" height="18" rx="1.5"/><path d="M16.5 3v18"/><path d="M3 12h6"/><path d="M6 9v6"/>'),
  colRight: svg('<rect x="3" y="3" width="9" height="18" rx="1.5"/><path d="M7.5 3v18"/><path d="M15 12h6"/><path d="M18 9v6"/>'),
  rowDelete: svg('<rect x="3" y="8" width="18" height="8" rx="1.5"/><path d="m9.5 10 5 4"/><path d="m14.5 10-5 4"/>'),
  colDelete: svg('<rect x="8" y="3" width="8" height="18" rx="1.5"/><path d="m10 9.5 4 5"/><path d="m14 9.5-4 5"/>'),
  tableDelete: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>'),
};

const ICONS = {
  bold: svg('<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z"/>'),
  italic: svg('<path d="M19 4h-9"/><path d="M14 20H5"/><path d="M15 4 9 20"/>'),
  strike: svg('<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><path d="M4 12h16"/>'),
  code: svg('<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  ul: svg('<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>'),
  ol: svg('<path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>'),
  task: svg('<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>'),
  quote: svg('<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.76-2.02-2-2H4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .01-1 1.03V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.76-2.02-2-2h-4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>'),
  codeBlock: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m10 9-3 3 3 3"/><path d="m14 15 3-3-3-3"/>'),
  hr: svg('<path d="M3 12h18"/>'),
  table: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M3 15h18"/><path d="M10 4v16"/>'),
  template: svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>'),
  expand: svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>'),
  collapse: svg('<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>'),
  text: svg('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
  clear: svg('<path d="M4 7V4h16v3"/><path d="M5 20h6"/><path d="M13 4 8 20"/><path d="m15 15 5 5"/><path d="m20 15-5 5"/>'),
};

function readStoredMode(): EditorMode | null {
  try {
    const value = localStorage.getItem(MODE_KEY);
    return value === 'visual' || value === 'markdown' ? value : null;
  } catch {
    return null;
  }
}

function storeMode(mode: EditorMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Storage blocked: the choice just is not remembered.
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const BLOCK_TAGS = /^(P|DIV|LI|H[1-6]|PRE|BLOCKQUOTE)$/;

/** Set while another feature drives KanbanFlow's editor programmatically. */
let autoVisualPaused = false;

export function setAutoVisualPaused(paused: boolean): void {
  autoVisualPaused = paused;
}

class VisualEditor {
  readonly editor: HTMLElement;
  private readonly options: WysiwygOptions;
  private readonly tab: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly content: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly tableTools: HTMLElement;
  private readonly linkForm: HTMLElement;
  private readonly linkInput: HTMLInputElement;
  private readonly hint: HTMLElement;
  private readonly status: HTMLElement;
  private readonly statusWords: HTMLElement;
  private readonly statusInfo: HTMLElement;
  private readonly bubble: HTMLElement;
  private readonly menu: PopupMenu;
  private readonly buttons = new Map<string, HTMLButtonElement[]>();
  private readonly commands: Command[];
  private active = false;
  private switching = false;
  private lastSynced = '';
  private syncTimer: number | undefined;
  private pollTimer: number | undefined;
  private hintTimer: number | undefined;
  private savedRange: Range | null = null;
  /** Text node + offset of the `/` (blocks) or `@` (mentions) that opened the menu. */
  private slashAnchor: { node: Text; offset: number; char: '/' | '@' } | null = null;
  private selecting = false;
  private swallowEscapeUp = false;
  /** Task item where Enter was pressed: the new item gets a checkbox too. */
  private taskEnterFrom: HTMLElement | null = null;
  private bubbleFrame = 0;
  // Drafts
  private draftKey: string | null = null;
  private original = '';
  private draftTimer: number | undefined;
  private draftDone = false;
  private banner: HTMLElement | null = null;
  private readonly cleanups: Array<() => void> = [];

  constructor(editor: HTMLElement, options: WysiwygOptions) {
    this.editor = editor;
    this.options = options;

    this.tab = document.createElement('button');
    this.tab.type = 'button';
    this.tab.className = `${TAB_CLASS} okt-wysiwyg-tab`;
    this.tab.setAttribute('data-okt', 'wysiwyg-tab');
    this.tab.textContent = 'Visual';
    this.tab.title = 'Editor visual (se guarda como Markdown)';
    this.tab.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.active) void this.activate({ focus: true, remember: true });
    });

    this.panel = document.createElement('div');
    this.panel.className = 'okt-wysiwyg';
    this.panel.setAttribute('data-okt', 'wysiwyg');

    this.toolbar = document.createElement('div');
    this.toolbar.className = 'okt-wysiwyg__toolbar';
    this.toolbar.setAttribute('role', 'toolbar');
    this.toolbar.setAttribute('aria-label', 'Formato');

    this.content = document.createElement('div');
    this.content.className = 'okt-wysiwyg__content markdown';
    this.content.contentEditable = 'true';
    this.content.spellcheck = true;
    this.content.setAttribute('role', 'textbox');
    this.content.setAttribute('aria-multiline', 'true');
    this.content.setAttribute('aria-label', 'Editor visual');
    this.content.dataset.placeholder = 'Escribe… o pulsa «/» para insertar un bloque';

    this.linkForm = document.createElement('div');
    this.linkForm.className = 'okt-wysiwyg__linkForm';
    this.linkForm.hidden = true;
    this.linkInput = document.createElement('input');
    this.linkInput.type = 'url';
    this.linkInput.placeholder = 'https://… (vacío para quitar el enlace)';
    this.linkInput.setAttribute('aria-label', 'URL del enlace');
    const linkOk = document.createElement('button');
    linkOk.type = 'button';
    linkOk.textContent = 'Aplicar';
    linkOk.addEventListener('mousedown', (e) => e.preventDefault());
    linkOk.addEventListener('click', () => this.applyLink());
    this.linkForm.append(this.linkInput, linkOk);

    this.hint = document.createElement('div');
    this.hint.className = 'okt-wysiwyg__hint';
    this.hint.setAttribute('role', 'status');

    this.status = document.createElement('div');
    this.status.className = 'okt-wysiwyg__status';
    this.statusWords = document.createElement('span');
    this.statusInfo = document.createElement('span');
    this.statusInfo.className = 'okt-wysiwyg__statusInfo';
    this.status.append(this.statusWords, this.statusInfo);

    this.bubble = document.createElement('div');
    this.bubble.className = 'okt-wysiwyg__bubble';
    this.bubble.setAttribute('role', 'toolbar');
    this.bubble.setAttribute('aria-label', 'Formato del texto seleccionado');
    this.bubble.hidden = true;

    this.menu = new PopupMenu((item) => this.pickMenuItem(item));

    this.commands = this.buildCommands();
    for (const cmd of this.commands) {
      if (cmd.id.startsWith('sep')) {
        const sep = document.createElement('span');
        sep.className = 'okt-wysiwyg__sep';
        this.toolbar.appendChild(sep);
        continue;
      }
      this.toolbar.appendChild(this.commandButton(cmd, cmd.end));
      if (cmd.bubble) this.bubble.appendChild(this.commandButton(cmd));
    }

    this.tableTools = this.buildTableTools();

    this.panel.append(
      this.toolbar,
      this.linkForm,
      this.content,
      this.hint,
      this.status,
      this.bubble,
      this.tableTools,
      this.menu.el,
    );
    this.bindEvents();
    this.place();
    if (options.drafts) this.initDrafts();
    this.updateStatus();
  }

  private commandButton(cmd: Command, end = false): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `okt-wysiwyg__btn${end ? ' okt-wysiwyg__btn--end' : ''}`;
    btn.title = cmd.title;
    btn.setAttribute('aria-label', cmd.title);
    btn.innerHTML = cmd.icon;
    // Keep the caret / selection in the content while clicking.
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      this.content.focus();
      cmd.run();
      this.scheduleSync();
      this.updateButtons();
    });
    const list = this.buttons.get(cmd.id) ?? [];
    list.push(btn);
    this.buttons.set(cmd.id, list);
    return btn;
  }

  /** Floating menu above the table the caret is in. */
  private buildTableTools(): HTMLElement {
    const tools = document.createElement('div');
    tools.className = 'okt-wysiwyg__tableMenu';
    tools.setAttribute('role', 'toolbar');
    tools.setAttribute('aria-label', 'Tabla');
    tools.hidden = true;
    // Keep the caret in the cell while clicking.
    tools.addEventListener('mousedown', (e) => e.preventDefault());

    type Action = {
      icon: string;
      title: string;
      danger?: boolean;
      run: (cell: HTMLTableCellElement) => HTMLElement | null;
    };
    const groups: Action[][] = [
      [
        {
          icon: TABLE_ICONS.rowAbove,
          title: 'Insertar fila encima',
          run: (cell) => addRow(cell, false).cells[cell.cellIndex] ?? null,
        },
        {
          icon: TABLE_ICONS.rowBelow,
          title: 'Insertar fila debajo',
          run: (cell) => addRow(cell, true).cells[cell.cellIndex] ?? null,
        },
        {
          icon: TABLE_ICONS.colLeft,
          title: 'Insertar columna a la izquierda',
          run: (cell) => {
            addColumn(cell, false);
            return cell.previousElementSibling as HTMLElement | null;
          },
        },
        {
          icon: TABLE_ICONS.colRight,
          title: 'Insertar columna a la derecha',
          run: (cell) => {
            addColumn(cell, true);
            return cell.nextElementSibling as HTMLElement | null;
          },
        },
      ],
      [
        {
          icon: TABLE_ICONS.rowDelete,
          title: 'Quitar fila',
          run: (cell) => {
            const next = deleteRow(cell);
            if (!next) this.showHint('La fila de títulos no se puede quitar (quita la tabla entera).');
            return next ?? cell;
          },
        },
        {
          icon: TABLE_ICONS.colDelete,
          title: 'Quitar columna',
          run: (cell) => {
            const next = deleteColumn(cell);
            if (!next) this.showHint('La tabla necesita al menos una columna.');
            return next ?? cell;
          },
        },
      ],
      [
        {
          icon: TABLE_ICONS.tableDelete,
          title: 'Quitar tabla',
          danger: true,
          run: (cell) => {
            const table = cell.closest('table');
            const next = (table?.nextElementSibling ?? table?.previousElementSibling) as HTMLElement | null;
            table?.remove();
            return next;
          },
        },
      ],
    ];

    groups.forEach((group, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'okt-wysiwyg__sep';
        tools.appendChild(sep);
      }
      for (const action of group) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `okt-wysiwyg__btn${action.danger ? ' okt-wysiwyg__btn--danger' : ''}`;
        btn.innerHTML = action.icon;
        btn.title = action.title;
        btn.setAttribute('aria-label', action.title);
        btn.addEventListener('click', () => {
          const cell = this.closest('td, th') as HTMLTableCellElement | null;
          if (!cell) return;
          this.content.focus();
          const target = action.run(cell);
          if (target?.isConnected) this.caretIn(target, true);
          if (!this.content.firstChild) this.content.innerHTML = '<p><br></p>';
          this.scheduleSync();
          this.updateButtons();
        });
        tools.appendChild(btn);
      }
    });
    return tools;
  }

  /** Shows the table menu above the table holding the caret (or hides it). */
  private updateTableMenu(): void {
    const table = this.active ? this.closest('table') : null;
    for (const t of this.content.querySelectorAll('table.okt-table-active')) {
      if (t !== table) t.classList.remove('okt-table-active');
    }
    if (!table) {
      this.tableTools.hidden = true;
      return;
    }
    table.classList.add('okt-table-active');
    this.tableTools.hidden = false;
    const panel = this.panel.getBoundingClientRect();
    const content = this.content.getBoundingClientRect();
    const rect = table.getBoundingClientRect();
    const height = this.tableTools.offsetHeight;
    // Above the table; pinned to the top of the visible area when the
    // table's top edge is scrolled out of view.
    let top = rect.top - height - 6;
    if (top < content.top + 2) top = Math.min(content.top + 2, rect.bottom - height);
    const left = Math.max(
      panel.left + 4,
      Math.min(rect.left, panel.right - this.tableTools.offsetWidth - 4),
    );
    this.tableTools.style.top = `${Math.round(top - panel.top)}px`;
    this.tableTools.style.left = `${Math.round(left - panel.left)}px`;
  }

  // ── Placement ────────────────────────────────────────────────────────

  private textarea(): HTMLTextAreaElement | null {
    return this.editor.querySelector<HTMLTextAreaElement>(
      `:scope > ${TEXTAREA_SELECTOR}, :scope > ${HIGHLIGHT_SELECTOR} > ${TEXTAREA_SELECTOR}`,
    );
  }

  /** The textarea, or its @mention highlight wrapper (new comments). */
  private inputBlock(textarea: HTMLTextAreaElement): HTMLElement {
    const parent = textarea.parentElement;
    return parent && parent !== this.editor && parent.matches(HIGHLIGHT_SELECTOR)
      ? parent
      : textarea;
  }

  private kfTabs(): HTMLButtonElement[] {
    return Array.from(
      this.editor.querySelectorAll<HTMLButtonElement>(
        `.taskDetails-textEditorTabs > .${TAB_CLASS}:not(.okt-wysiwyg-tab)`,
      ),
    );
  }

  /** (Re)inserts the tab and panel if KanbanFlow re-rendered the editor. */
  place(): void {
    const tabs = this.editor.querySelector('.taskDetails-textEditorTabs');
    if (tabs && this.tab.parentElement !== tabs) tabs.prepend(this.tab);

    const textarea = this.textarea();
    const block = textarea ? this.inputBlock(textarea) : null;
    if (block) {
      if (block.nextElementSibling !== this.panel) block.after(this.panel);
    } else if (!this.panel.isConnected) {
      const bottom = this.editor.querySelector(
        ':scope > .taskDetails-textEditorToolbarBottom',
      );
      this.editor.insertBefore(this.panel, bottom);
    }
    if (this.banner) {
      const ref = block ?? this.panel;
      if (ref.isConnected && this.banner.nextElementSibling !== ref) ref.before(this.banner);
    }
  }

  // ── Mode switching ───────────────────────────────────────────────────

  async activate({
    focus,
    remember,
  }: {
    focus: boolean;
    remember: boolean;
  }): Promise<void> {
    let textarea = this.textarea();
    if (!textarea) {
      // In Preview: go back to Write first (the textarea is re-created).
      const write = this.kfTabs()[0];
      if (!write) return;
      this.switching = true;
      write.click();
      this.switching = false;
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      textarea = this.textarea();
      if (!textarea) return;
      this.place();
    }

    const hadFocus = document.activeElement === textarea;
    this.render(textarea.value);
    this.active = true;
    this.editor.classList.add(ON_CLASS);
    this.tab.classList.add(TAB_SELECTED);
    for (const kfTab of this.kfTabs()) kfTab.classList.remove(TAB_SELECTED);
    if (remember) storeMode('visual');

    window.clearInterval(this.pollTimer);
    this.pollTimer = window.setInterval(() => this.poll(), POLL_MS);

    if (focus || hadFocus) this.focusEnd();
    this.updateButtons();
  }

  deactivate(selectTab?: HTMLElement): void {
    if (!this.active) return;
    this.flush();
    this.active = false;
    window.clearInterval(this.pollTimer);
    this.hideLinkForm(false);
    this.closeMenu();
    this.bubble.hidden = true;
    this.tableTools.hidden = true;
    if (document.fullscreenElement === this.panel) void document.exitFullscreen();
    this.editor.classList.remove(ON_CLASS);
    this.tab.classList.remove(TAB_SELECTED);
    // Vue does not re-add the class when its own state did not change.
    selectTab?.classList.add(TAB_SELECTED);
  }

  // ── Sync ─────────────────────────────────────────────────────────────

  private render(markdown: string): void {
    this.content.replaceChildren(sanitizeHtml(markdownToHtml(markdown)));
    if (!this.content.firstChild) this.content.innerHTML = '<p><br></p>';
    decorateTaskItems(this.content);
    this.lastSynced = markdown;
    this.updateStatus();
  }

  private scheduleSync(): void {
    window.clearTimeout(this.syncTimer);
    this.syncTimer = window.setTimeout(() => this.flush(), SYNC_DELAY_MS);
  }

  /** Writes the editor content (as Markdown) into KanbanFlow's textarea. */
  flush(): void {
    if (this.syncTimer === undefined) return;
    window.clearTimeout(this.syncTimer);
    this.syncTimer = undefined;
    const textarea = this.textarea();
    if (!textarea) return;
    const markdown = htmlToMarkdown(this.content);
    if (markdown !== textarea.value) setTextareaValue(textarea, markdown);
    this.lastSynced = markdown;
    this.updateStatus();
  }

  private updateStatus(): void {
    const text = this.active ? this.content.innerText : (this.textarea()?.value ?? '');
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    this.statusWords.textContent = `${words} ${words === 1 ? 'palabra' : 'palabras'}`;
  }

  private setStatusInfo(text: string): void {
    this.statusInfo.textContent = text;
  }

  /** Picks up changes KanbanFlow made to the textarea (attachments…). */
  private poll(): void {
    if (!this.editor.isConnected) {
      this.dispose();
      return;
    }
    const textarea = this.textarea();
    if (!textarea || this.syncTimer !== undefined) return;
    if (textarea.value !== this.lastSynced) {
      this.render(textarea.value);
      this.showHint('Contenido actualizado desde KanbanFlow.');
    }
  }

  // ── Events ───────────────────────────────────────────────────────────

  private on<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Document,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    capture = false,
  ): void {
    target.addEventListener(type, handler as EventListener, capture);
    this.cleanups.push(() =>
      target.removeEventListener(type, handler as EventListener, capture),
    );
  }

  private bindEvents(): void {
    this.on(this.content, 'input', (e) => {
      this.continueTaskAfterEnter(e as InputEvent);
      if (this.menu.isOpen && this.slashAnchor) this.updateSlash();
      else this.maybeOpenSlash(e as InputEvent);
      this.autoFormat(e as InputEvent);
      this.scheduleSync();
    });

    this.on(this.content, 'keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (this.menu.isOpen && this.onMenuKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const cell = this.closest('td, th') as HTMLTableCellElement | null;
      if (cell && !mod && this.onTableKey(e, cell)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        this.flush();
        this.editor
          .querySelector<HTMLButtonElement>('.taskDetails-textEditorPrimaryButton')
          ?.click();
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.openLinkForm();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        document.execCommand('strikeThrough');
      } else if (e.key === 'Enter' && !e.shiftKey && !mod) {
        this.continueTask();
      } else if (e.key === 'Backspace' && !mod && this.removeTaskBoxAtCaret()) {
        e.preventDefault();
      } else if (e.key === 'Tab' && this.closest('li')) {
        e.preventDefault();
        this.indentItem(this.closest('li') as HTMLElement, e.shiftKey);
      }
      // Keep KanbanFlow's board shortcuts out of the editor (Escape still
      // reaches the dialog).
      if (e.key !== 'Escape') e.stopPropagation();
    });
    this.on(this.content, 'keyup', (e) => {
      if (e.key !== 'Escape' || this.swallowEscapeUp) e.stopPropagation();
      if (e.key === 'Escape') this.swallowEscapeUp = false;
    });
    this.on(this.content, 'keypress', (e) => e.stopPropagation());

    // Task checkboxes: toggle and sync (they live in non-editable spans).
    this.on(this.content, 'click', (e) => {
      const input = e.target as HTMLElement;
      if (!(input instanceof HTMLInputElement) || !input.classList.contains(TASK_CHECK_CLASS)) {
        return;
      }
      syncCheckAttribute(input);
      this.scheduleSync();
    });
    this.on(this.content, 'mousedown', (e) => {
      // Do not move the caret into the checkbox span.
      if ((e.target as Element).classList?.contains(TASK_CHECK_CLASS)) e.stopPropagation();
      this.selecting = true;
      this.bubble.hidden = true;
    });
    this.on(document, 'mouseup', () => {
      if (!this.selecting) return;
      this.selecting = false;
      this.updateBubble();
    });
    this.on(this.content, 'blur', () => {
      document.documentElement.classList.remove(VISUAL_FOCUS_CLASS);
      // KanbanFlow's @ dropdown (opened from the hidden textarea) must not
      // pop up once the editor loses the focus.
      hideKanbanFlowDropdowns();
      // Clicking the menu / toolbar keeps the focus (mousedown is prevented).
      this.closeMenu();
      this.bubble.hidden = true;
      this.tableTools.hidden = true;
      for (const t of this.content.querySelectorAll('table.okt-table-active')) {
        t.classList.remove('okt-table-active');
      }
    });
    this.on(this.content, 'focus', () => {
      document.documentElement.classList.add(VISUAL_FOCUS_CLASS);
      this.updateTableMenu();
    });
    this.on(this.content, 'scroll', () => {
      this.closeMenu();
      this.bubble.hidden = true;
      this.updateTableMenu();
    });
    this.on(document, 'fullscreenchange', () => {
      const on = document.fullscreenElement === this.panel;
      this.panel.classList.toggle('okt-wysiwyg--full', on);
      this.updateButtons();
      if (on) this.setStatusInfo('⌘/Ctrl+Enter guarda · Esc sale de pantalla completa');
      else if (this.statusInfo.textContent?.startsWith('⌘')) this.setStatusInfo('');
      if (this.active) this.content.focus();
    });

    this.on(this.content, 'paste', (e) => this.onPaste(e));
    this.on(this.content, 'drop', (e) => {
      if (e.dataTransfer?.files.length) {
        e.preventDefault();
        this.showHint(
          'Para adjuntar archivos o imágenes usa los botones de adjuntar / imagen o la pestaña Write.',
        );
      }
    });

    // Flush before KanbanFlow's Save reads the textarea.
    this.on(
      this.editor,
      'mousedown',
      (e) => {
        if ((e.target as Element).closest('.taskDetails-textEditorPrimaryButton')) {
          this.flush();
        }
      },
      true,
    );

    // KanbanFlow's own Write / Preview tabs leave the visual mode.
    this.on(
      this.editor,
      'click',
      (e) => {
        const tab = (e.target as Element).closest<HTMLElement>(`.${TAB_CLASS}`);
        if (!tab || tab === this.tab || this.switching || !this.active) return;
        const isWrite = tab === this.kfTabs()[0];
        this.deactivate(isWrite ? tab : undefined);
        if (isWrite) {
          storeMode('markdown');
          requestAnimationFrame(() => this.textarea()?.focus());
        }
      },
      true,
    );

    this.on(document, 'selectionchange', () => {
      if (!this.active) return;
      const sel = document.getSelection();
      if (this.content.contains(sel?.anchorNode ?? null)) {
        this.updateButtons();
        if (this.menu.isOpen && this.slashAnchor) this.updateSlash();
      }
      cancelAnimationFrame(this.bubbleFrame);
      this.bubbleFrame = requestAnimationFrame(() => this.updateBubble());
    });

    this.on(this.linkInput, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        this.applyLink();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.hideLinkForm(true);
      }
    });
  }

  private onPaste(e: ClipboardEvent): void {
    const data = e.clipboardData;
    if (!data) return;
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    if (!html && !text) {
      if (data.files.length) {
        e.preventDefault();
        this.showHint(
          'Las imágenes se pegan desde la pestaña Write (KanbanFlow las sube como adjunto).',
        );
      }
      return;
    }
    e.preventDefault();
    if (html) {
      // Normalize through Markdown: drops styles / unsupported markup.
      const clean = sanitizeHtmlString(markdownToHtml(htmlToMarkdown(sanitizeHtmlString(html))));
      document.execCommand('insertHTML', false, clean);
      decorateTaskItems(this.content);
    } else {
      document.execCommand('insertText', false, text);
    }
    this.scheduleSync();
  }

  // ── Lists ────────────────────────────────────────────────────────────

  /** Tab / Shift+Tab in a list: bullet sub-items inside their parent item. */
  private indentItem(li: HTMLElement, outdent: boolean): void {
    if (outdent) {
      // Top-level item: let the browser take it out of the list.
      if (!outdentListItem(li)) document.execCommand('outdent');
    } else if (!indentListItem(li)) {
      this.showHint('El primer elemento de una lista no se puede sangrar.');
    }
    this.scheduleSync();
    this.updateButtons();
  }

  // ── Selection helpers ────────────────────────────────────────────────

  private closest(selector: string): HTMLElement | null {
    const node = document.getSelection()?.anchorNode ?? null;
    const el = node instanceof Element ? node : node?.parentElement;
    const match = el?.closest<HTMLElement>(selector) ?? null;
    return match && this.content.contains(match) && match !== this.content
      ? match
      : null;
  }

  private currentBlock(): HTMLElement | null {
    let node: Node | null = document.getSelection()?.anchorNode ?? null;
    while (node && node !== this.content) {
      if (node instanceof HTMLElement && BLOCK_TAGS.test(node.tagName)) return node;
      node = node.parentNode;
    }
    return null;
  }

  private focusEnd(): void {
    this.content.focus();
    const range = document.createRange();
    range.selectNodeContents(this.content);
    range.collapse(false);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  // ── Commands ─────────────────────────────────────────────────────────

  private toggleBlock(tag: string): void {
    const block = this.currentBlock();
    const inside = block?.tagName === tag.toUpperCase() || Boolean(this.closest(tag));
    document.execCommand('formatBlock', false, inside ? '<p>' : `<${tag}>`);
  }

  private toggleQuote(): void {
    const quote = this.closest('blockquote');
    if (!quote) {
      document.execCommand('formatBlock', false, '<blockquote>');
      return;
    }
    quote.replaceWith(...Array.from(quote.childNodes));
  }

  private toggleInlineCode(): void {
    const code = this.closest('code');
    if (code && !code.closest('pre')) {
      code.replaceWith(document.createTextNode(code.textContent ?? ''));
      return;
    }
    const sel = document.getSelection();
    const text = sel && !sel.isCollapsed ? sel.toString() : 'código';
    document.execCommand('insertHTML', false, `<code>${escapeHtml(text)}</code>`);
  }

  /** Bullet / numbered list, kept out of paragraphs (Chrome nests it in the `<p>`). */
  private insertList(command: 'insertUnorderedList' | 'insertOrderedList'): void {
    document.execCommand(command);
    unwrapListsFromParagraphs(this.content);
  }

  /** List items touched by the selection (the caret's item when collapsed). */
  private selectedItems(): HTMLElement[] {
    const sel = document.getSelection();
    if (!sel?.rangeCount) return [];
    const range = sel.getRangeAt(0);
    const caretItem = this.closest('li');
    if (range.collapsed) return caretItem ? [caretItem] : [];
    const items = Array.from(this.content.querySelectorAll<HTMLElement>('li')).filter(
      // Its own line, not just a nested sub-item, must be selected.
      (li) =>
        Array.from(li.childNodes).some(
          (n) => !/^(UL|OL)$/.test(n.nodeName) && range.intersectsNode(n),
        ),
    );
    return items.length ? items : caretItem ? [caretItem] : [];
  }

  /**
   * Checklist: turns the selected lines into `[ ]` tasks (making them a list
   * first), or back into plain items when all of them already are tasks.
   */
  private toggleTask(): void {
    let items = this.selectedItems();
    if (!items.length) {
      this.insertList('insertUnorderedList');
      items = this.selectedItems();
    }
    if (!items.length) return;
    const allTasks = items.every((li) => taskBoxOf(li));
    for (const li of items) {
      const box = taskBoxOf(li);
      if (allTasks) {
        box?.remove();
        continue;
      }
      if (box) continue;
      decorateTaskItems(li);
      if (taskBoxOf(li)) continue;
      const first = li.firstChild;
      const target = first && /^(P|DIV)$/.test(first.nodeName) ? first : li;
      target.insertBefore(createTaskBox(false), target.firstChild);
    }
    this.caretAfterTaskBox();
    this.scheduleSync();
  }

  /**
   * A collapsed caret left before (or on) the new checkbox would type the text
   * in front of it: move it right after the checkbox.
   */
  private caretAfterTaskBox(): void {
    const sel = document.getSelection();
    const li = this.closest('li');
    const box = li ? taskBoxOf(li) : null;
    if (!sel?.isCollapsed || !sel.rangeCount || !box) return;
    const caret = sel.getRangeAt(0);
    const after = document.createRange();
    after.setStartAfter(box);
    after.collapse(true);
    if (after.comparePoint(caret.startContainer, caret.startOffset) >= 0) return;
    sel.removeAllRanges();
    sel.addRange(after);
  }

  /**
   * Backspace right after a task checkbox removes the checkbox (the item
   * stays as a normal list item) instead of joining it with the previous one.
   */
  private removeTaskBoxAtCaret(): boolean {
    const sel = document.getSelection();
    const li = this.closest('li');
    const box = li ? taskBoxOf(li) : null;
    if (!sel?.isCollapsed || !sel.rangeCount || !li || !box) return false;
    const caret = sel.getRangeAt(0);
    const before = document.createRange();
    before.setStartAfter(box);
    // The caret must be after the box…
    if (before.comparePoint(caret.startContainer, caret.startOffset) < 0) return false;
    // …with no text in between.
    before.setEnd(caret.startContainer, caret.startOffset);
    if (before.toString().replace(/ /g, ' ').trim()) return false;
    box.remove();
    this.scheduleSync();
    return true;
  }

  /** Enter on a task: the new item is a task too; on an empty one, leave the list. */
  private continueTask(): void {
    this.taskEnterFrom = null;
    const li = this.closest('li');
    const box = li ? taskBoxOf(li) : null;
    if (!li || !box) return;
    if (!li.textContent?.trim()) {
      // Only the checkbox: drop it so Chrome ends the list as usual.
      box.remove();
      return;
    }
    // Chrome splits the item right after this keydown; the `input` event that
    // follows adds the checkbox (synchronously, before any other key).
    this.taskEnterFrom = li;
  }

  private continueTaskAfterEnter(e: InputEvent): void {
    const from = this.taskEnterFrom;
    this.taskEnterFrom = null;
    const next = from && e.inputType === 'insertParagraph' ? this.closest('li') : null;
    if (!next || next === from || taskBoxOf(next)) return;
    const newBox = createTaskBox(false);
    const first = next.firstChild;
    const target = first && /^(P|DIV)$/.test(first.nodeName) ? first : next;
    target.insertBefore(newBox, target.firstChild);
    // Keep the caret after the checkbox.
    const range = document.createRange();
    range.setStartAfter(newBox);
    range.collapse(true);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private openLinkForm(): void {
    const sel = document.getSelection();
    this.savedRange =
      sel && sel.rangeCount && this.content.contains(sel.anchorNode)
        ? sel.getRangeAt(0).cloneRange()
        : null;
    const link = this.closest('a');
    this.linkInput.value = link?.getAttribute('href') ?? '';
    this.linkForm.hidden = false;
    this.linkInput.focus();
    this.linkInput.select();
  }

  private hideLinkForm(restoreFocus: boolean): void {
    this.linkForm.hidden = true;
    if (restoreFocus) this.restoreRange();
  }

  private restoreRange(): void {
    this.content.focus();
    if (!this.savedRange) return;
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(this.savedRange);
  }

  private applyLink(): void {
    const url = this.linkInput.value.trim();
    this.hideLinkForm(true);
    const link = this.closest('a');
    if (!url) {
      if (link) {
        const range = document.createRange();
        range.selectNodeContents(link);
        const sel = document.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand('unlink');
      }
    } else if (!/^(https?:|mailto:|\/)/i.test(url) && /^[a-z][\w+.-]*:/i.test(url)) {
      this.showHint('Solo se admiten enlaces http(s), mailto o relativos.');
      return;
    } else {
      const href = /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(url) ? `https://${url}` : url;
      const sel = document.getSelection();
      if (link) {
        link.setAttribute('href', href);
      } else if (sel && !sel.isCollapsed) {
        document.execCommand('createLink', false, href);
      } else {
        document.execCommand(
          'insertHTML',
          false,
          `<a href="${escapeHtml(href).replace(/"/g, '&quot;')}">${escapeHtml(href)}</a>`,
        );
      }
    }
    this.scheduleSync();
  }


  // ── `/` block menu ───────────────────────────────────────────────────

  private menuItems(): MenuItem[] {
    const items: MenuItem[] = this.commands
      .filter((cmd) => cmd.slash)
      .map((cmd) => ({
        id: cmd.id,
        label: cmd.slash as string,
        icon: cmd.icon,
        keywords: cmd.keywords,
        group: 'Bloques',
        run: cmd.run,
      }));
    return items.concat(this.templateItems());
  }

  private templateItems(): MenuItem[] {
    return this.options.templates.map((t, i) => ({
      id: `template-${i}`,
      label: t.name,
      icon: ICONS.template,
      keywords: 'plantilla template',
      group: 'Plantillas',
      run: () => this.insertTemplate(t),
    }));
  }

  /** People to mention: `@Full Name`, as KanbanFlow writes it. */
  private mentionItems(): MenuItem[] {
    return mentionUsers().map((user) => ({
      id: `mention-${user.id}`,
      label: user.name,
      icon: avatarElement(user).outerHTML,
      run: () => document.execCommand('insertText', false, `@${user.name} `),
    }));
  }

  /**
   * `/` (blocks) or `@` (mentions) typed at the start of a block or after a
   * space opens the menu.
   */
  private maybeOpenSlash(e: InputEvent): void {
    const char = e.data;
    if (e.inputType !== 'insertText' || (char !== '/' && char !== '@')) return;
    const sel = document.getSelection();
    const node = sel?.anchorNode;
    if (!sel || !node || node.nodeType !== Node.TEXT_NODE || !sel.isCollapsed) return;
    if (this.closest('pre, code, a')) return;
    const offset = sel.anchorOffset - 1;
    const text = node as Text;
    if (text.data[offset] !== char) return;
    const before = text.data[offset - 1];
    if (before !== undefined && !/\s/.test(before)) return;
    const items = char === '@' ? this.mentionItems() : this.menuItems();
    if (!items.length) return;
    this.slashAnchor = { node: text, offset, char };
    this.menu.setMode(char === '@' ? 'mentions' : 'blocks');
    this.menu.open(items, '');
    this.positionMenuAtCaret();
  }

  private updateSlash(): void {
    const anchor = this.slashAnchor;
    const sel = document.getSelection();
    if (
      !anchor ||
      !sel ||
      sel.anchorNode !== anchor.node ||
      sel.anchorOffset <= anchor.offset ||
      anchor.node.data[anchor.offset] !== anchor.char
    ) {
      this.closeMenu();
      return;
    }
    const query = anchor.node.data.slice(anchor.offset + 1, sel.anchorOffset).replace(/ /g, ' ');
    if (query.length > 30 || /\s\s|^\s/.test(query)) {
      this.closeMenu();
      return;
    }
    this.menu.filter(query);
    if (!this.menu.count && /\s$/.test(query)) {
      this.closeMenu();
      return;
    }
    this.positionMenuAtCaret();
  }

  private positionMenuAtCaret(): void {
    const sel = document.getSelection();
    if (!sel?.rangeCount) return;
    const range = sel.getRangeAt(0).cloneRange();
    let rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const block = this.currentBlock() ?? this.content;
      rect = block.getBoundingClientRect();
    }
    placeNear(this.menu.el, this.panel, rect, 'below');
  }

  /** Returns true when the key was handled by the menu. */
  private onMenuKey(e: KeyboardEvent): boolean {
    switch (e.key) {
      case 'ArrowDown':
        this.menu.move(1);
        return true;
      case 'ArrowUp':
        this.menu.move(-1);
        return true;
      case 'Enter':
      case 'Tab':
        if (this.menu.pick()) return true;
        this.closeMenu();
        return false;
      case 'Escape':
        this.closeMenu();
        this.swallowEscapeUp = true;
        return true;
      default:
        return false;
    }
  }

  private closeMenu(): void {
    this.menu.close();
    this.slashAnchor = null;
  }

  private pickMenuItem(item: MenuItem): void {
    const anchor = this.slashAnchor;
    const sel = document.getSelection();
    this.content.focus();
    if (anchor && sel && anchor.node.isConnected) {
      // Remove the `/query` text first.
      const end = sel.anchorNode === anchor.node ? sel.anchorOffset : anchor.offset + 1;
      const range = document.createRange();
      range.setStart(anchor.node, anchor.offset);
      range.setEnd(anchor.node, Math.max(end, anchor.offset + 1));
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete');
    } else if (this.savedRange) {
      this.restoreRange();
    }
    this.closeMenu();
    item.run();
    this.scheduleSync();
    this.updateButtons();
  }

  /** Toolbar "Plantilla" button: the menu with only the templates. */
  private openTemplateMenu(): void {
    const sel = document.getSelection();
    this.savedRange =
      sel?.rangeCount && this.content.contains(sel.anchorNode)
        ? sel.getRangeAt(0).cloneRange()
        : null;
    const items = this.templateItems();
    if (!items.length) {
      this.showHint('No hay plantillas. Añádelas en Opciones → Editor visual.');
      return;
    }
    this.slashAnchor = null;
    this.menu.setMode('blocks');
    this.menu.open(items, '');
    const btn = this.buttons.get('template')?.[0];
    if (btn) placeNear(this.menu.el, this.panel, btn.getBoundingClientRect(), 'below');
  }

  private isEmpty(): boolean {
    return (
      !this.content.textContent?.trim() &&
      !this.content.querySelector('img, table, hr, li, .okt-task-box')
    );
  }

  private insertTemplate(template: Template): void {
    const nodes = this.insertBlocks(sanitizeHtml(markdownToHtml(template.markdown)));
    decorateTaskItems(this.content);
    const last = nodes[nodes.length - 1];
    if (last) this.caretIn(last, true);
  }

  /** Top-level block of the editor that holds the caret. */
  private topBlock(): HTMLElement | null {
    return this.topBlockOf(document.getSelection()?.anchorNode ?? null);
  }

  private topBlockOf(start: Node | null): HTMLElement | null {
    let node = start;
    while (node && node.parentNode !== this.content) node = node.parentNode;
    return node instanceof HTMLElement ? node : null;
  }

  /**
   * Inserts whole blocks (lists, tables, headings…) at the caret's
   * top-level block: replacing it when empty, after it otherwise. Chrome's
   * `insertHTML` mangles lists and tables inside paragraphs, so this works on
   * the DOM directly. Returns the inserted elements.
   */
  private insertBlocks(fragment: DocumentFragment): HTMLElement[] {
    // Whitespace between blocks (Marked output) is not content.
    for (const node of Array.from(fragment.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) node.remove();
    }
    const nodes = Array.from(fragment.children) as HTMLElement[];
    let block = this.topBlock();
    // `/` typed on an empty list item: drop that item.
    const li = this.closest('li');
    if (li && block && !li.textContent?.trim() && !li.querySelector('img, ul, ol, .okt-task-box')) {
      const prev = li.previousElementSibling ?? li.parentElement?.previousElementSibling;
      li.remove();
      if (!block.querySelector('li')) {
        const emptyList = block;
        block = (emptyList.previousElementSibling as HTMLElement | null) ?? null;
        emptyList.remove();
        if (!block) {
          this.content.prepend(fragment);
          return nodes;
        }
      } else if (prev) {
        // Keep the caret's list as the reference block.
        block = this.topBlockOf(prev);
      }
    }
    const empty =
      block &&
      /^(P|DIV|H[1-6])$/.test(block.nodeName) &&
      !block.textContent?.trim() &&
      !block.querySelector('img');
    if (this.isEmpty()) {
      this.content.replaceChildren(fragment);
    } else if (block && empty) {
      block.replaceWith(fragment);
    } else if (block) {
      block.after(fragment);
    } else {
      this.content.appendChild(fragment);
    }
    // Leave somewhere to keep typing after a table / list at the end.
    const last = nodes[nodes.length - 1];
    if (last && !last.nextElementSibling && /^(TABLE|UL|OL|PRE|HR|BLOCKQUOTE)$/.test(last.nodeName)) {
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      last.after(p);
    }
    return nodes;
  }

  // ── Tables ───────────────────────────────────────────────────────────

  private insertTable(): void {
    if (this.closest('td, th')) {
      this.showHint('Ya estás dentro de una tabla.');
      return;
    }
    const [table] = this.insertBlocks(sanitizeHtml(tableHtml()));
    const first = (table as HTMLTableElement | undefined)?.rows[0]?.cells[0];
    if (first) this.selectCell(first);
  }

  private caretIn(el: HTMLElement, atEnd = false): void {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!atEnd);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private selectCell(cell: HTMLElement): void {
    const range = document.createRange();
    range.selectNodeContents(cell);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  /** Tab / Shift+Tab move between cells, Enter goes down (no line breaks). */
  private onTableKey(e: KeyboardEvent, cell: HTMLTableCellElement): boolean {
    if (e.key === 'Tab') {
      const next = siblingCell(cell, !e.shiftKey, !e.shiftKey);
      if (next) this.selectCell(next);
      this.scheduleSync();
      return true;
    }
    if (e.key === 'Enter') {
      if (e.shiftKey) return true;
      const next = cellBelow(cell);
      if (next) this.caretIn(next, true);
      this.scheduleSync();
      return true;
    }
    return false;
  }

  // ── Selection toolbar ────────────────────────────────────────────────

  private updateBubble(): void {
    if (!this.options.bubble || !this.active || this.selecting) return;
    const sel = document.getSelection();
    const show =
      sel &&
      !sel.isCollapsed &&
      sel.rangeCount > 0 &&
      document.activeElement === this.content &&
      this.content.contains(sel.anchorNode) &&
      this.content.contains(sel.focusNode) &&
      Boolean(sel.toString().trim()) &&
      !this.menu.isOpen;
    if (!show) {
      this.bubble.hidden = true;
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    this.bubble.hidden = false;
    placeNear(this.bubble, this.panel, rect, 'above');
  }

  // ── Full screen ──────────────────────────────────────────────────────

  private toggleFullscreen(): void {
    if (document.fullscreenElement === this.panel) {
      void document.exitFullscreen();
      return;
    }
    this.panel.requestFullscreen?.().catch(() => {
      this.showHint('El navegador no ha permitido la pantalla completa.');
    });
  }

  // ── Drafts ───────────────────────────────────────────────────────────

  private initDrafts(): void {
    const textarea = this.textarea();
    if (!textarea || autoVisualPaused) return;
    const context = scrapeTaskContext();
    const taskKey = context.taskId ?? (context.title ? `t:${context.title}` : null);
    if (!taskKey) return;
    this.original = textarea.value;
    const kind = this.editor.classList.contains('taskDetails-descriptionEditor')
      ? 'description'
      : 'comment';
    this.draftKey = draftKey(taskKey, kind, this.original);

    const draft = readDraft(this.draftKey);
    if (draft) {
      if (!draft.markdown.trim() || draft.markdown.trim() === this.original.trim()) {
        removeDraft(this.draftKey);
      } else {
        this.showDraftBanner(draft);
      }
    }

    this.on(this.editor, 'input', (e) => {
      if (e.target instanceof HTMLTextAreaElement && e.target.matches(TEXTAREA_SELECTOR)) {
        this.scheduleDraft();
      }
    });
    // Save / Cancel (also programmatic clicks, e.g. ⌘+Enter): no draft.
    this.on(
      this.editor,
      'click',
      (e) => {
        const target = e.target as Element;
        if (
          target.closest(
            '.taskDetails-textEditorPrimaryButton, .taskDetails-editButton--secondary',
          )
        ) {
          this.finishDraft();
        }
      },
      true,
    );
  }

  private scheduleDraft(): void {
    if (!this.draftKey || this.draftDone) return;
    window.clearTimeout(this.draftTimer);
    this.draftTimer = window.setTimeout(() => this.saveDraft(), DRAFT_DELAY_MS);
  }

  private saveDraft(): void {
    window.clearTimeout(this.draftTimer);
    this.draftTimer = undefined;
    if (!this.draftKey || this.draftDone) return;
    const textarea = this.textarea();
    if (!textarea) return;
    const markdown = textarea.value;
    if (markdown.trim() === this.original.trim()) {
      removeDraft(this.draftKey);
      this.setStatusInfo('');
      return;
    }
    writeDraft(this.draftKey, { markdown, original: this.original, savedAt: Date.now() });
    if (!this.statusInfo.textContent?.startsWith('⌘')) {
      this.setStatusInfo('Borrador guardado en este navegador');
    }
  }

  private finishDraft(): void {
    this.draftDone = true;
    window.clearTimeout(this.draftTimer);
    this.draftTimer = undefined;
    if (this.draftKey) removeDraft(this.draftKey);
    this.banner?.remove();
    this.banner = null;
  }

  private showDraftBanner(draft: Draft): void {
    const banner = document.createElement('div');
    banner.className = 'okt-wysiwyg__draft';
    banner.setAttribute('data-okt', 'wysiwyg-draft');
    banner.setAttribute('role', 'status');
    const text = document.createElement('span');
    const changed = draft.original.trim() !== this.original.trim();
    text.textContent =
      `Tienes un borrador sin guardar (${timeAgo(draft.savedAt)}).` +
      (changed ? ' Ojo: el texto guardado ha cambiado desde entonces.' : '');
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = 'Restaurar';
    restore.addEventListener('click', (e) => {
      e.stopPropagation();
      const textarea = this.textarea();
      if (!textarea) {
        this.showHint('Vuelve a Visual o Write para restaurar el borrador.');
        return;
      }
      setTextareaValue(textarea, draft.markdown);
      if (this.active) this.render(draft.markdown);
      else this.updateStatus();
      banner.remove();
      this.banner = null;
    });
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.textContent = 'Descartar';
    discard.className = 'okt-wysiwyg__draftDiscard';
    discard.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.draftKey) removeDraft(this.draftKey);
      banner.remove();
      this.banner = null;
    });
    banner.append(text, restore, discard);
    this.banner = banner;
    this.place();
  }

  private buildCommands(): Command[] {
    const state = (name: string) => () => document.queryCommandState(name);
    const heading = (n: number): Command => ({
      id: `h${n}`,
      title: `Título ${n}`,
      icon: `<span class="okt-wysiwyg__h">H${n}</span>`,
      run: () => this.toggleBlock(`h${n}`),
      active: () => this.currentBlock()?.tagName === `H${n}`,
      slash: `Título ${n}`,
      keywords: `h${n} encabezado heading`,
    });
    return [
      heading(1),
      heading(2),
      heading(3),
      { id: 'sep1', title: '', icon: '', run: () => {} },
      { id: 'bold', title: 'Negrita (⌘/Ctrl+B)', icon: ICONS.bold, run: () => document.execCommand('bold'), active: state('bold'), bubble: true },
      { id: 'italic', title: 'Cursiva (⌘/Ctrl+I)', icon: ICONS.italic, run: () => document.execCommand('italic'), active: state('italic'), bubble: true },
      { id: 'strike', title: 'Tachado (⌘/Ctrl+Shift+X)', icon: ICONS.strike, run: () => document.execCommand('strikeThrough'), active: state('strikeThrough'), bubble: true },
      { id: 'code', title: 'Código en línea', icon: ICONS.code, run: () => this.toggleInlineCode(), active: () => Boolean(this.closest('code')) && !this.closest('pre'), bubble: true },
      { id: 'link', title: 'Enlace (⌘/Ctrl+K)', icon: ICONS.link, run: () => this.openLinkForm(), active: () => Boolean(this.closest('a')), bubble: true },
      { id: 'sep2', title: '', icon: '', run: () => {} },
      { id: 'ul', title: 'Lista', icon: ICONS.ul, run: () => this.insertList('insertUnorderedList'), active: state('insertUnorderedList'), slash: 'Lista', keywords: 'viñetas bullet ul' },
      { id: 'ol', title: 'Lista numerada', icon: ICONS.ol, run: () => this.insertList('insertOrderedList'), active: state('insertOrderedList'), slash: 'Lista numerada', keywords: 'números ol ordenada' },
      { id: 'task', title: 'Tarea [ ]', icon: ICONS.task, run: () => this.toggleTask(), slash: 'Tarea', keywords: 'checklist casilla todo check' },
      { id: 'quote', title: 'Cita', icon: ICONS.quote, run: () => this.toggleQuote(), active: () => Boolean(this.closest('blockquote')), slash: 'Cita', keywords: 'quote blockquote' },
      { id: 'pre', title: 'Bloque de código', icon: ICONS.codeBlock, run: () => this.toggleBlock('pre'), active: () => Boolean(this.closest('pre')), slash: 'Bloque de código', keywords: 'code pre' },
      { id: 'table', title: 'Tabla', icon: ICONS.table, run: () => this.insertTable(), active: () => Boolean(this.closest('td, th')), slash: 'Tabla', keywords: 'table' },
      { id: 'hr', title: 'Separador', icon: ICONS.hr, run: () => document.execCommand('insertHorizontalRule'), slash: 'Separador', keywords: 'línea hr divider' },
      { id: 'sep3', title: '', icon: '', run: () => {} },
      { id: 'template', title: 'Insertar plantilla', icon: ICONS.template, run: () => this.openTemplateMenu() },
      {
        id: 'clear',
        title: 'Quitar formato',
        icon: ICONS.clear,
        run: () => {
          document.execCommand('removeFormat');
          document.execCommand('formatBlock', false, '<p>');
        },
        slash: 'Texto normal',
        keywords: 'párrafo paragraph quitar formato',
      },
      {
        id: 'fullscreen',
        title: 'Pantalla completa',
        icon: ICONS.expand,
        run: () => this.toggleFullscreen(),
        active: () => document.fullscreenElement === this.panel,
        end: true,
      },
    ];
  }

  private updateButtons(): void {
    for (const cmd of this.commands) {
      const btns = this.buttons.get(cmd.id);
      if (!btns || !cmd.active) continue;
      let on = false;
      try {
        on = cmd.active();
      } catch {
        on = false;
      }
      for (const btn of btns) btn.setAttribute('aria-pressed', String(on));
    }
    const full = document.fullscreenElement === this.panel;
    for (const btn of this.buttons.get('fullscreen') ?? []) {
      if (btn.dataset.full === String(full)) continue;
      btn.dataset.full = String(full);
      btn.innerHTML = full ? ICONS.collapse : ICONS.expand;
      btn.title = full ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa';
    }
    this.updateTableMenu();
  }

  /** Markdown shortcuts while typing: `- `, `1. `, `# `, `> `, ``` ``` ```. */
  private autoFormat(e: InputEvent): void {
    if (
      e.inputType !== 'insertText' ||
      (e.data !== ' ' && e.data !== '\u00a0' && e.data !== '`')
    ) {
      return;
    }
    const sel = document.getSelection();
    const node = sel?.anchorNode;
    if (!sel || !node || node.nodeType !== Node.TEXT_NODE) return;
    const block = this.currentBlock();
    if (!block || !/^(P|DIV|LI)$/.test(block.tagName)) return;
    const first = document.createTreeWalker(block, NodeFilter.SHOW_TEXT).nextNode();
    if (first !== node) return;
    // Chrome inserts a non-breaking space when typing a trailing space.
    const before = (node as Text).data
      .slice(0, sel.anchorOffset)
      .replace(/\u00a0/g, ' ');

    // Inside a list only `[] ` → `[ ] ` (task) applies.
    if (block.tagName === 'LI') {
      if (/^\[ ?\] $/.test(before) && !taskBoxOf(block)) {
        const text = node as Text;
        text.data = text.data.slice(sel.anchorOffset);
        text.parentNode?.insertBefore(createTaskBox(false), text);
        const range = document.createRange();
        range.setStart(text, 0);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      return;
    }

    const rules: Array<[RegExp, () => void]> = [
      [/^[-*] $/, () => this.insertList('insertUnorderedList')],
      [/^1[.)] $/, () => this.insertList('insertOrderedList')],
      [/^\[ ?\] $/, () => this.toggleTask()],
      [/^(#{1,6}) $/, () => document.execCommand('formatBlock', false, `<h${before.length - 1}>`)],
      [/^> $/, () => document.execCommand('formatBlock', false, '<blockquote>')],
      [/^```$/, () => document.execCommand('formatBlock', false, '<pre>')],
    ];
    for (const [re, apply] of rules) {
      if (!re.test(before)) continue;
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, sel.anchorOffset);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete');
      apply();
      return;
    }
  }

  private showHint(message: string): void {
    this.hint.textContent = message;
    this.hint.classList.add('okt-wysiwyg__hint--visible');
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => {
      this.hint.classList.remove('okt-wysiwyg__hint--visible');
    }, 4000);
  }

  dispose(): void {
    this.flush();
    // Editor closed without Save / Cancel: keep what was typed.
    if (this.draftTimer !== undefined) this.saveDraft();
    if (document.fullscreenElement === this.panel) void document.exitFullscreen();
    this.banner?.remove();
    window.clearInterval(this.pollTimer);
    window.clearTimeout(this.hintTimer);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    if (this.active) {
      this.editor.classList.remove(ON_CLASS);
      const write = this.kfTabs()[0];
      if (write && !this.kfTabs().some((t) => t.classList.contains(TAB_SELECTED))) {
        write.classList.add(TAB_SELECTED);
      }
    }
    this.active = false;
    this.tab.remove();
    this.panel.remove();
    instances.delete(this.editor);
  }
}

const instances = new Map<HTMLElement, VisualEditor>();

export function mountWysiwyg(options: WysiwygOptions): () => void {
  const removeStyle = mountStyle('wysiwyg-style', css);
  // Chrome: Enter creates <p> (→ Markdown paragraphs), not <div>.
  document.execCommand('defaultParagraphSeparator', false, 'p');
  if (options.drafts) pruneDrafts();

  const startMode = (): EditorMode =>
    options.defaultMode === 'last'
      ? (readStoredMode() ?? 'visual')
      : options.defaultMode;

  const onEditors = (editors: HTMLElement[]) => {
    for (const [el, instance] of instances) {
      if (!el.isConnected) instance.dispose();
    }
    for (const editor of editors) {
      const existing = instances.get(editor);
      if (existing) {
        existing.place();
        continue;
      }
      const instance = new VisualEditor(editor, options);
      instances.set(editor, instance);
      if (startMode() === 'visual' && !autoVisualPaused) {
        void instance.activate({ focus: false, remember: false });
      }
    }
  };

  const unwatch = watchElements(EDITOR_SELECTOR, onEditors);
  const unmountMentions = mountMentions();

  return () => {
    unwatch();
    unmountMentions();
    for (const instance of Array.from(instances.values())) instance.dispose();
    removeStyle();
  };
}
