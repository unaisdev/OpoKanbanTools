import type { RelationKind } from './relations';

export const KIND_ORDER: RelationKind[] = ['dependsOn', 'requiredBy', 'relatesTo'];
export const KIND_LABEL: Record<RelationKind, string> = {
  dependsOn: 'Depende de',
  requiredBy: 'Requerida por',
  relatesTo: 'Relacionada con',
};

export const LINK_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M6.75 9.25a2.75 2.75 0 0 0 3.9.1l1.9-1.9a2.75 2.75 0 0 0-3.9-3.9l-.9.9M9.25 6.75a2.75 2.75 0 0 0-3.9-.1l-1.9 1.9a2.75 2.75 0 0 0 3.9 3.9l.9-.9"/></svg>`;
export const WAIT_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5" fill="currentColor"/><path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
export const CHECK_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}

/**
 * Task id in a KanbanFlow task link: `/board/<board>#/task-details/<task>`
 * (same board) or `/t/<task>` (another board).
 */
export const linkTaskId = (href: string | null): string | null =>
  href?.match(/(?:task-details|^\/t)\/([A-Za-z0-9]+)/)?.[1] ?? null;
