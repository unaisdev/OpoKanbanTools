/**
 * Day helpers shared by the board tools: local day keys and the day a card
 * was finished, read from the group label KanbanFlow draws in a Done column
 * (`Today`, `Yesterday`, `Wednesday, 9 December`).
 */

export function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** `2026-12-15` in local time. */
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Day key of the Done group a card is in, or null outside a dated group. */
export function doneGroupDay(card: HTMLElement, now: Date): string | null {
  const label = card.closest('.task-group')?.querySelector(':scope > .task-groupLabel');
  if (!label) return null;
  const text = Array.from(label.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '')
    .join('')
    .trim()
    .toLowerCase();
  if (text === 'today') return dayKey(now);
  if (text === 'yesterday') return dayKey(new Date(now.getTime() - 86_400_000));
  const date = new Date(`${text.replace(/^[a-z]+,\s*/, '')} ${now.getFullYear()}`);
  if (Number.isNaN(date.getTime())) return null;
  // `9 December` read in January is last year's.
  if (date.getTime() > now.getTime() + 86_400_000) date.setFullYear(date.getFullYear() - 1);
  return dayKey(date);
}

/** Start of the last working day (Monday–Friday) before `now`'s day. */
export function lastWorkdayStart(now: Date): number {
  const day = new Date(startOfDay(now));
  do {
    day.setDate(day.getDate() - 1);
  } while (day.getDay() === 0 || day.getDay() === 6);
  return day.getTime();
}
