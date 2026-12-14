/**
 * Allowlist sanitizer for the HTML shown in the visual editor (rendered task
 * descriptions / comments and pasted content). Unknown elements are unwrapped,
 * dangerous ones dropped, and only safe attributes / URLs are kept.
 */

const ALLOWED = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'STRIKE', 'CODE', 'PRE',
  'BLOCKQUOTE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR',
  'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
]);

/** Removed together with their content. */
const DROPPED = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT',
  'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'LINK',
  'META', 'HEAD', 'TITLE',
]);

function safeUrl(value: string | null, image = false): string | null {
  if (!value) return null;
  const url = value.trim();
  if (/^(https?:|mailto:)/i.test(url)) return url;
  if (image && /^data:image\/(png|gif|jpe?g|webp);/i.test(url)) return url;
  // Relative URLs (attachments, board links) but no other schemes.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  return null;
}

/** Table structure elements: whitespace text inside them is dropped. */
const TABLE_PARTS = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR']);

function copyChildren(src: Node, dest: Node, doc: Document): void {
  for (const child of Array.from(src.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (TABLE_PARTS.has(dest.nodeName) && !child.textContent?.trim()) continue;
      dest.appendChild(doc.createTextNode(child.textContent ?? ''));
      continue;
    }
    if (!(child instanceof Element)) continue;
    const tag = child.tagName.toUpperCase();
    if (DROPPED.has(tag)) continue;
    if (!ALLOWED.has(tag)) {
      copyChildren(child, dest, doc);
      continue;
    }
    const el = doc.createElement(tag.toLowerCase());
    if (tag === 'A') {
      const href = safeUrl(child.getAttribute('href'));
      if (href) el.setAttribute('href', href);
    } else if (tag === 'IMG') {
      const src = safeUrl(child.getAttribute('src'), true);
      if (!src) continue;
      el.setAttribute('src', src);
      const alt = child.getAttribute('alt');
      if (alt) el.setAttribute('alt', alt);
    } else if (tag === 'OL') {
      const start = child.getAttribute('start');
      if (start && /^\d+$/.test(start)) el.setAttribute('start', start);
    } else if (tag === 'TH' || tag === 'TD') {
      const align = child.getAttribute('align');
      if (align && /^(left|right|center)$/.test(align)) {
        el.setAttribute('align', align);
      }
    } else if (tag === 'CODE') {
      const lang = child.getAttribute('class')?.match(/language-[\w-]+/)?.[0];
      if (lang) el.className = lang;
    }
    copyChildren(child, el, doc);
    dest.appendChild(el);
  }
}

/** Parses `html` inertly and returns a sanitized fragment for `document`. */
export function sanitizeHtml(html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const fragment = document.createDocumentFragment();
  copyChildren(parsed.body, fragment, document);
  return fragment;
}

/** Sanitized HTML as a string (for `insertHTML`). */
export function sanitizeHtmlString(html: string): string {
  const box = document.createElement('div');
  box.appendChild(sanitizeHtml(html));
  return box.innerHTML;
}
