/**
 * Page-side helpers shared by the tools that read the GitHub PR linked to a
 * task ("Estado de PR", "PRs apiladas").
 */
import type { OktResponse } from '@/src/core/messaging';
import { getBoardData } from '@/src/inject/boardData';
import { parsePrUrl, type PrRef, type PrStatus } from './types';

export type LinkedPr = PrRef & { url: string };

/**
 * taskId → the PR linked in the custom field `fieldName` (case-insensitive),
 * falling back to any custom field holding a PR URL. Read from the board
 * snapshot taken at page load.
 */
export function collectLinkedPrs(fieldName: string): Map<string, LinkedPr> {
  const wanted = fieldName.trim().toLowerCase();
  const linked = new Map<string, LinkedPr>();
  for (const task of getBoardData()?.tasks.values() ?? []) {
    const entries = Object.entries(task.customFields);
    const preferred = entries.find(([name]) => name.toLowerCase() === wanted);
    const ordered = preferred ? [preferred, ...entries] : entries;
    for (const [, value] of ordered) {
      const pr = parsePrUrl(value);
      if (pr) {
        linked.set(task.id, pr);
        break;
      }
    }
  }
  return linked;
}

/** Asks the service worker for the status of `prs` (keyed by `prKey`). */
export async function requestPrStatuses(
  prs: PrRef[],
): Promise<Record<string, PrStatus>> {
  const response = (await browser.runtime.sendMessage({
    type: 'PR_STATUS',
    action: 'status',
    payload: { prs: prs.map(({ owner, repo, number }) => ({ owner, repo, number })) },
  })) as OktResponse | undefined;
  if (!response?.ok) {
    throw new Error(
      response && 'error' in response ? response.error : 'Sin respuesta de la extensión',
    );
  }
  return ('data' in response ? response.data : {}) as Record<string, PrStatus>;
}
