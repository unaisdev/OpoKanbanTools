export type PrRef = {
  owner: string;
  repo: string;
  number: number;
};

export type PrStatus =
  | {
      state: 'OPEN' | 'CLOSED' | 'MERGED';
      draft: boolean;
      title: string;
      /** APPROVED | CHANGES_REQUESTED | REVIEW_REQUIRED, or null. */
      review: string | null;
      /** Rollup of the last commit's checks (SUCCESS, FAILURE, PENDING…). */
      checks: string | null;
      /** Branch the PR merges into (e.g. `main`, or another PR's branch). */
      base: string | null;
      /** The PR's own branch. */
      head: string | null;
    }
  | { error: string };

export const prKey = (pr: PrRef): string =>
  `${pr.owner}/${pr.repo}#${pr.number}`.toLowerCase();

const PR_URL_RE = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i;

export function parsePrUrl(text: string): (PrRef & { url: string }) | null {
  const m = PR_URL_RE.exec(text);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return {
    owner: m[1],
    repo: m[2],
    number: Number(m[3]),
    url: `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}`,
  };
}
