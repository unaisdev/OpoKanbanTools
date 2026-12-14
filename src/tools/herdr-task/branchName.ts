import type { TaskContext } from '@/src/core/types';
import { isValidBranch } from './nativeHost';

/** Repo convention: `type/scope-description` (see the /herdr-task skill). */
const TYPE_BY_LABEL: Record<string, string> = {
  'tp:bug': 'fix',
  'tp:us': 'feat',
  'tp:ts': 'chore',
  'tp:spike': 'spike',
};

const TYPE_BY_TITLE_TAG: Record<string, string> = {
  bug: 'fix',
  us: 'feat',
  ts: 'chore',
  spike: 'spike',
};

const SCOPE_BY_LABEL: Record<string, string> = {
  'pr:app': 'app',
  'pr:web': 'web',
};

const STOPWORDS = new Set(
  'a al con de del el en la las lo los o para por que se su sus un una uno y e the of to and in on for with an'.split(
    ' ',
  ),
);

const MAX_WORDS = 6;

function slugWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !STOPWORDS.has(w));
}

export type BranchProposal = {
  branch: string;
  /** Where it comes from, shown under the input. */
  source: 'link' | 'labels' | 'title';
  /** `type/` or `type/scope-`, to prepend to an English description. */
  prefix: string;
};

/**
 * Branch name for the task: a branch linked in the task (GitHub tree/branch
 * link) wins; otherwise `type/scope-description` from its `tp:` / `pr:` labels
 * and title. The description here is a slug of the (usually Spanish) title:
 * the dialog replaces it with Claude's English one (`suggestBranch`) and lets
 * the person edit the result.
 */
export function proposeBranch(task: TaskContext): BranchProposal {
  const linked = task.links.branchHints.find((b) => isValidBranch(b) && b !== 'main');
  if (linked) return { branch: linked, source: 'link', prefix: '' };

  const labels = task.labels.map((l) => l.trim().toLowerCase());
  const tagMatch = /^\s*\[([a-z]+)\]/i.exec(task.title);
  const typeFromLabel = labels.map((l) => TYPE_BY_LABEL[l]).find(Boolean);
  const type =
    typeFromLabel ?? (tagMatch ? TYPE_BY_TITLE_TAG[tagMatch[1]!.toLowerCase()] : undefined) ?? 'feat';

  const scopes = [...new Set(labels.map((l) => SCOPE_BY_LABEL[l]).filter(Boolean))];
  const scope = scopes.length === 1 ? scopes[0] : undefined;

  const title = task.title.replace(/^\s*(\[[^\]]*\]\s*)+/, '');
  const words = slugWords(title).slice(0, MAX_WORDS);
  const description = words.length ? words.join('-') : (task.taskId ?? 'task').toLowerCase();

  const prefix = `${type}/${scope ? `${scope}-` : ''}`;
  return {
    branch: `${prefix}${description}`,
    source: typeFromLabel ? 'labels' : 'title',
    prefix,
  };
}
