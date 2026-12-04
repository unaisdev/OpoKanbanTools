/**
 * Fire categories (app, front, aula…) matched by task label, configured in
 * Options as one line per category:
 *
 *   app   | pr:app        | #2563eb
 *   aula  | pr:aula, pr:aula-* | #0d9488
 *
 * Labels are case-insensitive; a trailing `*` matches any label starting
 * with the text before it. The color is optional (gray when missing).
 */

export type FireCategory = {
  name: string;
  color: string;
  match: (label: string) => boolean;
};

export const DEFAULT_CATEGORIES = `app | pr:app | #2563eb
front | front | #9333ea
aula | pr:aula | #0d9488`;

const FALLBACK_COLOR = '#64748b';
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function labelMatcher(patterns: string[]): (label: string) => boolean {
  const exact = new Set<string>();
  const prefixes: string[] = [];
  for (const pattern of patterns) {
    if (pattern.endsWith('*')) prefixes.push(pattern.slice(0, -1));
    else exact.add(pattern);
  }
  return (label) => exact.has(label) || prefixes.some((p) => label.startsWith(p));
}

export function parseCategories(text: string): FireCategory[] {
  const categories: FireCategory[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [name = '', labels = '', color = ''] = line.split('|').map((part) => part.trim());
    const patterns = labels
      .split(',')
      .map((label) => label.trim().toLowerCase())
      .filter(Boolean);
    if (!name || !patterns.length) continue;
    categories.push({
      name,
      color: HEX.test(color) ? color : FALLBACK_COLOR,
      match: labelMatcher(patterns),
    });
  }
  return categories;
}
