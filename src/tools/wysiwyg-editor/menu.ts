/**
 * Small floating UI pieces of the visual editor, positioned inside the editor
 * panel (so they also work in full screen): the `/` block menu and the
 * selection toolbar.
 */

export type MenuItem = {
  id: string;
  label: string;
  icon: string;
  /** Extra words matched by the filter. */
  keywords?: string;
  group?: string;
  run: () => void;
};

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Places `el` (absolute, inside `panel`) next to `rect` (viewport coords). */
export function placeNear(
  el: HTMLElement,
  panel: HTMLElement,
  rect: DOMRect,
  where: 'below' | 'above',
): void {
  const box = panel.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  let left = where === 'above' ? rect.left + rect.width / 2 - width / 2 : rect.left;
  left = Math.max(box.left + 4, Math.min(left, box.right - width - 4));
  const viewportBottom = window.innerHeight;
  let top: number;
  if (where === 'above') {
    top = rect.top - height - 8;
    if (top < 4) top = rect.bottom + 8;
  } else {
    top = rect.bottom + 6;
    if (top + height > viewportBottom - 4) top = Math.max(4, rect.top - height - 6);
  }
  el.style.left = `${Math.round(left - box.left)}px`;
  el.style.top = `${Math.round(top - box.top)}px`;
}

export class PopupMenu {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private items: MenuItem[] = [];
  private filtered: MenuItem[] = [];
  private index = 0;

  constructor(private readonly onPick: (item: MenuItem) => void) {
    this.el = document.createElement('div');
    this.el.className = 'okt-wysiwyg__menu';
    this.el.setAttribute('role', 'listbox');
    this.el.setAttribute('aria-label', 'Insertar bloque');
    this.el.hidden = true;
    this.list = document.createElement('div');
    this.empty = document.createElement('div');
    this.empty.className = 'okt-wysiwyg__menuEmpty';
    this.empty.textContent = 'Sin resultados';
    this.el.append(this.list, this.empty);
    // Keep focus (and the caret) in the editor.
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
  }

  /** Block menu (`/`, templates) or people (`@`). */
  setMode(mode: 'blocks' | 'mentions'): void {
    this.el.classList.toggle('okt-wysiwyg__menu--mentions', mode === 'mentions');
    this.el.setAttribute('aria-label', mode === 'mentions' ? 'Mencionar' : 'Insertar bloque');
    this.empty.textContent = mode === 'mentions' ? 'Nadie con ese nombre' : 'Sin resultados';
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  get count(): number {
    return this.filtered.length;
  }

  open(items: MenuItem[], query: string): void {
    this.items = items;
    this.el.hidden = false;
    this.filter(query);
  }

  filter(query: string): void {
    const q = normalize(query.trim());
    this.filtered = q
      ? this.items.filter((item) =>
          normalize(`${item.label} ${item.keywords ?? ''} ${item.group ?? ''}`)
            .split(/\s+/)
            .some((word) => word.startsWith(q)) ||
          normalize(item.label).includes(q),
        )
      : this.items;
    this.index = 0;
    this.render();
  }

  move(delta: number): void {
    if (!this.filtered.length) return;
    this.index = (this.index + delta + this.filtered.length) % this.filtered.length;
    this.highlight();
  }

  pick(): boolean {
    const item = this.filtered[this.index];
    if (!item) return false;
    this.onPick(item);
    return true;
  }

  close(): void {
    this.el.hidden = true;
  }

  private render(): void {
    this.list.replaceChildren();
    let group: string | undefined;
    this.filtered.forEach((item, i) => {
      if (item.group && item.group !== group) {
        group = item.group;
        const title = document.createElement('div');
        title.className = 'okt-wysiwyg__menuGroup';
        title.textContent = group;
        this.list.appendChild(title);
      }
      const option = document.createElement('div');
      option.className = 'okt-wysiwyg__menuItem';
      option.setAttribute('role', 'option');
      option.dataset.index = String(i);
      option.innerHTML = `<span class="okt-wysiwyg__menuIcon">${item.icon}</span>`;
      const label = document.createElement('span');
      label.textContent = item.label;
      option.appendChild(label);
      option.addEventListener('mousemove', () => {
        if (this.index !== i) {
          this.index = i;
          this.highlight();
        }
      });
      option.addEventListener('click', () => {
        this.index = i;
        this.pick();
      });
      this.list.appendChild(option);
    });
    this.empty.hidden = this.filtered.length > 0;
    this.highlight();
  }

  private highlight(): void {
    for (const option of this.list.querySelectorAll<HTMLElement>('.okt-wysiwyg__menuItem')) {
      const on = Number(option.dataset.index) === this.index;
      option.setAttribute('aria-selected', String(on));
      if (!on) continue;
      // Scroll only the menu (scrollIntoView could move the dialog).
      const top = option.offsetTop;
      const bottom = top + option.offsetHeight;
      if (top < this.el.scrollTop) this.el.scrollTop = top - 4;
      else if (bottom > this.el.scrollTop + this.el.clientHeight) {
        this.el.scrollTop = bottom - this.el.clientHeight + 4;
      }
    }
  }
}
