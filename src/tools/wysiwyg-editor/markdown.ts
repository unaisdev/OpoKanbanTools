/**
 * Markdown ↔ HTML conversion matching KanbanFlow's own renderer:
 * GFM with `breaks` (a single newline is a line break), tables, `~~del~~`,
 * no real task checkboxes (`[ ]` stays text) and raw HTML shown as text.
 * KanbanFlow shows `*text*` as **bold**: only `_text_` is italic.
 *
 * The HTML → Markdown side is tuned to keep descriptions close to how people
 * write them by hand (`- ` bullets, `**bold**`, fenced code, bare URLs) and
 * to escape as little as possible.
 */
import { Marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { normalizeLists } from './lists';

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const marked = new Marked({ gfm: true, breaks: true, async: false });
marked.use({
  renderer: {
    // KanbanFlow shows `- [ ] item` as plain text, not as a checkbox.
    checkbox({ checked }) {
      return checked ? '[x] ' : '[ ] ';
    },
    // KanbanFlow renders `*text*` bold (only `_text_` is italic).
    em(token) {
      const inner = this.parser.parseInline(token.tokens);
      return /^\*(?!\*)/.test(token.raw) ? `<strong>${inner}</strong>` : `<em>${inner}</em>`;
    },
    // KanbanFlow escapes raw HTML; do the same so the editor matches it.
    html({ text }) {
      return escapeHtml(text);
    },
  },
});

export function markdownToHtml(markdown: string): string {
  return marked.parse(markdown) as string;
}

const WORD = /[\p{L}\p{N}]/u;

/** Minimal escaping: only what would otherwise change the rendered output. */
export function escapeMarkdown(text: string): string {
  let out = text
    .replace(/\\(?=[\\`*_{}[\]()#+\-.!~|<>])/g, '\\\\')
    .replace(/_/g, (_m, offset: number, s: string) =>
      WORD.test(s[offset - 1] ?? '') && WORD.test(s[offset + 1] ?? '')
        ? '_'
        : '\\_',
    )
    .replace(/\](?=\()/g, '\\]');
  // A lone `*`, `` ` `` or `~` cannot open emphasis / code / strikethrough.
  for (const [char, re] of [
    ['*', /\*/g],
    ['`', /`/g],
    ['~', /~/g],
  ] as const) {
    if (out.split(char).length > 2) out = out.replace(re, `\\${char}`);
  }
  return out
    .replace(/^(#{1,6}[ \t])/, '\\$1')
    .replace(/^([-+*][ \t])/, '\\$1')
    .replace(/^(\d+)\.([ \t])/, '$1\\.$2')
    .replace(/^>/, '\\>');
}

function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    // KanbanFlow shows `*text*` as bold: italic must be `_text_`.
    emDelimiter: '_',
    strongDelimiter: '**',
    // KanbanFlow renders single newlines as line breaks.
    br: '',
  });
  td.use(gfm);
  td.escape = escapeMarkdown;

  // Added rules take precedence over the built-in / plugin ones.
  td.addRule('oktStrikethrough', {
    filter: ['del', 's', 'strike' as keyof HTMLElementTagNameMap],
    replacement: (content) => `~~${content}~~`,
  });

  td.addRule('oktListItem', {
    filter: 'li',
    replacement: (content, node) => {
      const li = node as HTMLElement;
      const parent = li.parentNode as HTMLElement | null;
      let prefix = '- ';
      if (parent?.nodeName === 'OL') {
        const start = Number(parent.getAttribute('start') || 1);
        const index = Array.prototype.indexOf.call(parent.children, li);
        prefix = `${start + index}. `;
      }
      const body = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '\n')
        .replace(/\n/gm, `\n${' '.repeat(prefix.length)}`);
      return prefix + body + (li.nextSibling && !/\n$/.test(body) ? '\n' : '');
    },
  });

  // Task checkboxes (`.okt-task-box > input`) → `[ ] ` / `[x] `.
  td.addRule('oktTaskBox', {
    filter: (node) =>
      node.nodeName === 'SPAN' && node.classList.contains('okt-task-box'),
    replacement: (_content, node) =>
      (node as HTMLElement).querySelector('input')?.checked ? '[x] ' : '[ ] ',
  });

  // Links whose text is the URL itself stay bare (KanbanFlow autolinks them).
  td.addRule('oktBareUrl', {
    filter: (node) =>
      node.nodeName === 'A' &&
      Boolean(node.getAttribute('href')) &&
      node.textContent === node.getAttribute('href') &&
      /^https?:\/\//.test(node.getAttribute('href') ?? ''),
    replacement: (_content, node) =>
      (node as HTMLElement).getAttribute('href') ?? '',
  });

  // GFM tables: one line per row, `|` escaped, no line breaks in cells.
  // Header = `<thead>` row, or a first row of only `<th>` (DOM-agnostic:
  // Turndown's Node parser has no `rows` / `cells`).
  const isHeadingRow = (tr: HTMLTableRowElement): boolean => {
    const section = tr.parentElement;
    if (section?.nodeName === 'THEAD') return true;
    const firstSection = section?.nodeName === 'TABLE' || !section?.previousElementSibling;
    return (
      firstSection &&
      !tr.previousElementSibling &&
      Array.from(tr.children).every((c) => c.nodeName === 'TH')
    );
  };

  td.addRule('oktTableCell', {
    filter: ['th', 'td'],
    replacement: (content, node) => {
      const first = !(node as HTMLElement).previousElementSibling;
      const text = content
        .replace(/\n+/g, ' ')
        .replace(/(?<!\\)\|/g, '\\|')
        .trim();
      return `${first ? '| ' : ' '}${text}${text ? ' ' : ''}|`;
    },
  });

  td.addRule('oktTableRow', {
    filter: 'tr',
    replacement: (content, node) => {
      const tr = node as HTMLTableRowElement;
      if (!isHeadingRow(tr)) return `\n${content}`;
      const align: Record<string, string> = { left: ':--', right: '--:', center: ':-:' };
      const border = Array.from(tr.children)
        .map((c, i) => `${i === 0 ? '| ' : ' '}${align[(c.getAttribute('align') ?? '').toLowerCase()] ?? '---'} |`)
        .join('');
      return `\n${content}\n${border}`;
    },
  });

  // `<pre>` without `<code>` (created by the editor's "code block" button).
  td.addRule('oktPlainPre', {
    filter: (node) => node.nodeName === 'PRE' && !node.querySelector('code'),
    replacement: (_content, node) =>
      `\n\n\`\`\`\n${(node.textContent ?? '').replace(/\n$/, '')}\n\`\`\`\n\n`,
  });

  return td;
}

let turndown: TurndownService | null = null;

const LIST_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/;

/**
 * Loose lists (`<li><p>…`) come out with blank lines between items; keep
 * lists tight like people write them. Fenced code is left untouched.
 */
function tightenLists(markdown: string): string {
  const lines = markdown.split('\n');
  const out: string[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (/^[ \t]*(```|~~~)/.test(line)) inFence = !inFence;
    if (
      !inFence &&
      line === '' &&
      LIST_ITEM.test(out[out.length - 1] ?? '') &&
      LIST_ITEM.test(lines[i + 1] ?? '')
    ) {
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

export function htmlToMarkdown(html: string | HTMLElement): string {
  turndown ??= createTurndown();
  // Work on a copy: lists nested straight in a list are moved into an item.
  const root = document.createElement('div');
  if (typeof html === 'string') root.innerHTML = html;
  else root.append(...Array.from(html.childNodes, (n) => n.cloneNode(true)));
  normalizeLists(root);
  return tightenLists(
    turndown
      .turndown(root)
      .replace(/[ \t\u00a0]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n'),
  ).trim();
}
