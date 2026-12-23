/**
 * "Plantilla por tipo": when an opened task has no description and one of its
 * labels maps to a template (`tp:bug=Bug`), a card offers to start the
 * description with it. Nothing is saved: the editor opens with the template
 * so it can be filled in, and Save / Cancel stay with the user.
 */

import { watchElements } from '@/src/inject/domWatcher';
import { scrapeTaskContext } from '@/src/inject/taskParser';
import { setTextareaValue } from './tasks';
import type { Template } from './templates';

const DETAILS_SELECTOR = '.taskDetails';
const CARD_CLASS = 'okt-type-template';
const OPEN_TIMEOUT_MS = 3000;

export const DEFAULT_TYPE_TEMPLATES = `tp:bug=Bug
tp:us=Historia de usuario`;

/** `etiqueta=Plantilla` per line → lowercase label → template name. */
export function parseTypeTemplates(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at < 1) continue;
    const label = line.slice(0, at).trim().toLowerCase();
    const name = line.slice(at + 1).trim();
    if (label && name) map.set(label, name);
  }
  return map;
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

async function waitFor<T>(get: () => T | null, timeoutMs: number): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = get();
    if (value) return value;
    await nextFrame();
  }
  return null;
}

function labelsOf(details: HTMLElement): string[] {
  return Array.from(details.querySelectorAll('.taskDetails-labels-item'))
    .map((el) => (el.textContent ?? '').trim().toLowerCase())
    .filter(Boolean);
}

/** True when the task has a description with text (or one being edited). */
function hasDescription(details: HTMLElement): boolean {
  const section = details.querySelector('.taskDetails-descriptionSection');
  if (!section) return false;
  if (section.querySelector('textarea.taskDetails-textEditorInput')) return true;
  return Boolean(section.querySelector('.taskDetails-description')?.textContent?.trim());
}

/**
 * Opens KanbanFlow's description editor: the sidebar's Add → Description
 * when the task has none, or a click on the (empty) description.
 */
async function openDescriptionEditor(details: HTMLElement): Promise<HTMLTextAreaElement | null> {
  const textarea = () =>
    details.querySelector<HTMLTextAreaElement>(
      '.taskDetails-descriptionSection textarea.taskDetails-textEditorInput',
    );
  if (textarea()) return textarea();

  const existing = details.querySelector<HTMLElement>(
    '.taskDetails-descriptionSection .taskDetails-description',
  );
  if (existing) {
    existing.click();
  } else {
    details.querySelector<HTMLButtonElement>('.taskDetails-sidebar-addButton')?.click();
    const item = await waitFor(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>('li.menu-item')).find(
          (li) => li.offsetParent && /^description$/i.test(li.textContent?.trim() ?? ''),
        ) ?? null,
      OPEN_TIMEOUT_MS,
    );
    if (!item) return null;
    item.click();
  }
  return waitFor(textarea, OPEN_TIMEOUT_MS);
}

export function mountTypeTemplates(
  mapping: Map<string, string>,
  templates: Template[],
): () => void {
  /** Tasks whose card was closed with ×, so it does not come back. */
  const dismissed = new Set<string>();

  const templateFor = (details: HTMLElement): { label: string; template: Template } | null => {
    for (const label of labelsOf(details)) {
      const name = mapping.get(label);
      const template = name && templates.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (template) return { label, template };
    }
    return null;
  };

  const taskKey = (details: HTMLElement): string => {
    const context = scrapeTaskContext(details);
    return context.taskId ?? context.title;
  };

  const createCard = (details: HTMLElement, label: string, template: Template): HTMLElement => {
    const card = document.createElement('div');
    card.className = CARD_CLASS;
    card.setAttribute('data-okt', 'type-template');
    card.dataset.template = template.name;

    const text = document.createElement('span');
    text.className = `${CARD_CLASS}__text`;
    const tag = document.createElement('strong');
    tag.textContent = label;
    text.append('Tarea ', tag, ` sin descripción: ¿empezar con la plantilla «${template.name}»?`);

    const use = document.createElement('button');
    use.type = 'button';
    use.className = `${CARD_CLASS}__use`;
    use.textContent = 'Usar plantilla';
    use.addEventListener('click', async () => {
      use.disabled = true;
      const textarea = await openDescriptionEditor(details);
      if (!textarea) {
        use.disabled = false;
        text.textContent = 'No se pudo abrir la descripción (¿sin permiso de edición?).';
        return;
      }
      if (!textarea.value.trim()) setTextareaValue(textarea, template.markdown);
      card.remove();
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = `${CARD_CLASS}__close`;
    close.title = 'No usar plantilla en esta tarea';
    close.setAttribute('aria-label', close.title);
    close.textContent = '×';
    close.addEventListener('click', () => {
      dismissed.add(taskKey(details));
      card.remove();
    });

    card.append(text, use, close);
    return card;
  };

  const decorate = (list: HTMLElement[]): void => {
    for (const details of list) {
      const current = details.querySelector<HTMLElement>(`.${CARD_CLASS}`);
      const match = hasDescription(details) ? null : templateFor(details);
      if (!match || (dismissed.size > 0 && dismissed.has(taskKey(details)))) {
        current?.remove();
        continue;
      }
      if (current?.dataset.template === match.template.name) continue;
      current?.remove();
      const anchor = details.querySelector('.taskDetails-properties');
      if (!anchor) continue;
      anchor.after(createCard(details, match.label, match.template));
    }
  };

  const unwatch = watchElements(DETAILS_SELECTOR, decorate);
  return () => {
    unwatch();
    document.querySelectorAll(`.${CARD_CLASS}`).forEach((el) => el.remove());
  };
}
