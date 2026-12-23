import type { ParsedLinks, TaskContext } from '@/src/core/types';

const GITHUB_PR_RE =
  /https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/gi;
const GITHUB_TREE_RE =
  /https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/(?:tree|commits)\/([A-Za-z0-9._/-]+)/gi;
const BRANCH_HINT_RE =
  /(?:branch|rama)\s*[:=]\s*[`"]?([A-Za-z0-9._/-]+)/gi;

/** Match any sentry.io URL that looks like an issue link; parse carefully below. */
const SENTRY_URL_RE = /https?:\/\/(?:[\w.-]+\.)?sentry\.io\/[^\s<>"')\]]+/gi;

function pushUnique(list: string[], value: string) {
  const cleaned = value.replace(/[),.;]+$/, '').replace(/\/$/, '');
  if (cleaned && !list.includes(cleaned)) list.push(cleaned);
}

function parseSentryIssueUrl(
  raw: string,
): ParsedLinks['sentryIssue'] | undefined {
  let url: URL;
  try {
    url = new URL(raw.replace(/[),.;]+$/, ''));
  } catch {
    return undefined;
  }

  if (!/(?:^|\.)sentry\.io$/i.test(url.hostname)) return undefined;

  const apiBase = url.origin;
  const parts = url.pathname.split('/').filter(Boolean);

  // https://sentry.io/organizations/{org}/issues/{id}/
  // https://sentry.io/organizations/{org}/projects/{project}/issues/{id}/
  const orgIdx = parts.findIndex((p) => p === 'organizations');
  if (orgIdx >= 0 && parts[orgIdx + 1]) {
    const org = parts[orgIdx + 1]!;
    const issuesIdx = parts.indexOf('issues', orgIdx + 2);
    const issueId = issuesIdx >= 0 ? parts[issuesIdx + 1] : undefined;
    if (!issueId) return undefined;
    const projectsIdx = parts.indexOf('projects', orgIdx + 2);
    const project =
      projectsIdx >= 0 && projectsIdx < issuesIdx
        ? parts[projectsIdx + 1]
        : undefined;
    return {
      url: url.toString(),
      apiBase,
      org,
      issueId,
      ...(project ? { project } : {}),
    };
  }

  // https://{org}.sentry.io/issues/{id}/
  // https://{org}.sentry.io/projects/{project}/issues/{id}/
  // Region hosts (us/eu/de) need /organizations/{org}/… (handled above).
  const REGION_HOSTS = new Set(['www', 'us', 'eu', 'de', 'sentry']);
  const hostMatch = url.hostname.match(/^([\w-]+)\.sentry\.io$/i);
  const hostSlug = hostMatch?.[1]?.toLowerCase();
  if (hostSlug && !REGION_HOSTS.has(hostSlug)) {
    const org = hostMatch![1]!;
    const issuesIdx = parts.indexOf('issues');
    const issueId = issuesIdx >= 0 ? parts[issuesIdx + 1] : undefined;
    if (!issueId) return undefined;
    const projectsIdx = parts.indexOf('projects');
    const project =
      projectsIdx >= 0 && (issuesIdx < 0 || projectsIdx < issuesIdx)
        ? parts[projectsIdx + 1]
        : undefined;
    return {
      url: url.toString(),
      apiBase,
      org,
      issueId,
      ...(project ? { project } : {}),
    };
  }

  return undefined;
}

/** Every Sentry issue linked in `text` (deduplicated, in order). */
export function parseSentryIssues(text: string): NonNullable<ParsedLinks['sentryIssue']>[] {
  const issues: NonNullable<ParsedLinks['sentryIssue']>[] = [];
  for (const match of text.matchAll(SENTRY_URL_RE)) {
    const parsed = parseSentryIssueUrl(match[0]);
    if (parsed && !issues.some((i) => i.org === parsed.org && i.issueId === parsed.issueId)) {
      issues.push(parsed);
    }
  }
  return issues;
}

export function parseLinks(text: string): ParsedLinks {
  const links: ParsedLinks = { branchHints: [] };

  const prMatch = GITHUB_PR_RE.exec(text);
  if (prMatch?.[1] && prMatch[2] && prMatch[3]) {
    links.githubPr = {
      url: prMatch[0],
      owner: prMatch[1],
      repo: prMatch[2],
      number: Number(prMatch[3]),
    };
  }
  GITHUB_PR_RE.lastIndex = 0;

  let sentryMatch: RegExpExecArray | null;
  while ((sentryMatch = SENTRY_URL_RE.exec(text)) !== null) {
    const parsed = parseSentryIssueUrl(sentryMatch[0]);
    if (parsed) {
      links.sentryIssue = parsed;
      break;
    }
  }
  SENTRY_URL_RE.lastIndex = 0;

  let branchMatch: RegExpExecArray | null;
  while ((branchMatch = BRANCH_HINT_RE.exec(text)) !== null) {
    if (branchMatch[1]) pushUnique(links.branchHints, branchMatch[1]);
  }

  let treeMatch: RegExpExecArray | null;
  while ((treeMatch = GITHUB_TREE_RE.exec(text)) !== null) {
    if (treeMatch[1]) pushUnique(links.branchHints, treeMatch[1]);
  }

  return links;
}

function textOf(el: Element | null): string {
  return el?.textContent?.trim() ?? '';
}

/** Track last clicked task card so we can resolve ambiguous open panels. */
let lastClickedTaskId: string | null = null;

if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const card = (e.target as Element | null)?.closest?.('.task[data-taskid]');
      if (card instanceof HTMLElement && card.dataset.taskid) {
        lastClickedTaskId = card.dataset.taskid;
      }
    },
    true,
  );
}

function resolveTaskId(root: Document | Element, title: string): string | null {
  const attrId =
    (root instanceof Element ? root.getAttribute('data-task-id') : null) ??
    document.querySelector('[data-task-id]')?.getAttribute('data-task-id');
  if (attrId) return attrId;

  const matches = [...document.querySelectorAll('.task[data-taskid]')]
    .filter(
      (t) =>
        (t.querySelector('.task-name')?.textContent || '').trim() === title,
    )
    .map((t) => (t as HTMLElement).dataset.taskid)
    .filter(Boolean) as string[];

  if (matches.length === 1) return matches[0]!;
  if (matches.includes(lastClickedTaskId ?? '')) return lastClickedTaskId;

  const searchRoot = root instanceof Element ? root : document;
  const src =
    searchRoot
      .querySelector('img[src*="/taskattachmentimg/"]')
      ?.getAttribute('src') ||
    document
      .querySelector('.taskDetails-wrapper img[src*="/taskattachmentimg/"]')
      ?.getAttribute('src') ||
    '';
  return src.match(/taskattachmentimg\/[^/]+\/([A-Za-z0-9]+)-/)?.[1] || null;
}

/**
 * Best-effort scrape of the open KanbanFlow task panel.
 * Includes selectors from both the scaffold and the legacy KF CI Build extension.
 */
export function scrapeTaskContext(root: Document | Element = document): TaskContext {
  const titleEl =
    root.querySelector(
      [
        '.taskDetails-name',
        '.taskDialog-header-title',
        '#taskDialog [name="name"]',
        'textarea[name="name"]',
        'input[name="name"]',
        '[class*="task-details"] [class*="title"]',
        '.board-task-details-name',
      ].join(', '),
    ) ?? root.querySelector('h1, h2');

  const descriptionEl =
    root.querySelector(
      [
        '.taskDetails-description',
        '.taskDialog-description',
        '#taskDialog [contenteditable="true"]',
        '[class*="description"]',
        '.board-task-details-description',
        '[contenteditable="true"]',
      ].join(', '),
    ) ?? null;

  const labelEls = root.querySelectorAll(
    [
      '.taskDetails-labels-item',
      '.taskDialog-labels span',
      '[class*="label"]',
      '.board-task-details-labels span',
      '.label',
    ].join(', '),
  );

  const descriptionText = textOf(descriptionEl);
  const descriptionHtml = descriptionEl?.innerHTML ?? '';
  const title = textOf(titleEl);
  const taskId = resolveTaskId(root, title);

  const labels = Array.from(labelEls)
    .map((el) => textOf(el))
    .filter(Boolean)
    .slice(0, 20);

  return {
    taskId,
    title,
    descriptionText,
    descriptionHtml,
    labels,
    links: parseLinks(`${title}\n${descriptionText}\n${descriptionHtml}`),
  };
}
