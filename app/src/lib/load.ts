import {
  getAccount,
  getIssues,
  getLeftOut,
  getPulls,
  getRepos,
  getReposByName,
  getSignals,
  getViewer,
  isLeftOut,
} from '../github/api';
import { type Client, GitHubError, RateLimitError } from '../github/client';
import { emptyCells, getFindings } from '../github/findings';
import type { Account, FindingsByRepo, ItemList, Repo, Signals } from '../github/types';

export type Problem =
  | { kind: 'not-found' }
  | { kind: 'bad-key' }
  | { kind: 'limit'; resetAt: number }
  | { kind: 'offline' }
  | { kind: 'other'; message: string };

export interface Dashboard {
  account: Account | null;
  viewer: string | null;
  repos: Repo[];
  repoPage: number;
  hasMoreRepos: boolean;
  /** Repositories to leave out that a search found, as not every repository is loaded. */
  leftOut: Repo[];
  pulls: ItemList | null;
  issues: ItemList | null;
  signals: Signals | null;
  findings: FindingsByRepo;
  problem: Problem | null;
  done: boolean;
}

export const EMPTY: Dashboard = {
  account: null,
  viewer: null,
  repos: [],
  repoPage: 0,
  hasMoreRepos: false,
  leftOut: [],
  pulls: null,
  issues: null,
  signals: null,
  findings: {},
  problem: null,
  done: false,
};

export type Update = (change: (data: Dashboard) => Dashboard) => void;

export function toProblem(error: unknown): Problem {
  if (error instanceof RateLimitError) return { kind: 'limit', resetAt: error.resetAt };
  if (error instanceof GitHubError) {
    if (error.status === 401) return { kind: 'bad-key' };
    if (error.status === 404) return { kind: 'not-found' };
    return { kind: 'other', message: error.message || `GitHub answered ${error.status}` };
  }
  // fetch reports every network failure as a TypeError.
  if (error instanceof TypeError) return { kind: 'offline' };
  return { kind: 'other', message: error instanceof Error ? error.message : String(error) };
}

export const isAbort = (error: unknown) => (error as Error | null)?.name === 'AbortError';

const kept = (repos: Repo[], withLeftOut: boolean) =>
  withLeftOut ? repos : repos.filter((repo) => !isLeftOut(repo));

/** Loads findings for some repositories; without a key every cell says so and nothing is sent. */
export async function loadFindings(
  client: Client,
  account: Account,
  repos: Repo[],
  update: Update,
) {
  if (repos.length === 0) return;
  const start = emptyCells(client.hasToken ? 'loading' : 'needs-key');
  update((data) => ({
    ...data,
    findings: { ...data.findings, ...Object.fromEntries(repos.map((r) => [r.fullName, start])) },
  }));
  if (!client.hasToken) return;
  try {
    await getFindings(client, account, repos, (cells) =>
      update((data) => {
        const findings = { ...data.findings };
        for (const [repo, value] of Object.entries(cells)) {
          findings[repo] = { ...(findings[repo] ?? start), ...value };
        }
        return { ...data, findings };
      }),
    );
  } catch (error) {
    // Anything still loading was never answered. Say so rather than spin for ever.
    update((data) => ({
      ...data,
      findings: Object.fromEntries(
        Object.entries(data.findings).map(([repo, cells]) => [
          repo,
          Object.fromEntries(
            Object.entries(cells).map(([type, cell]) => [
              type,
              cell.state === 'loading' ? { ...cell, state: 'error' } : cell,
            ]),
          ) as typeof cells,
        ]),
      ),
    }));
    throw error;
  }
}

/** Reads a whole account in the order the page needs it, reporting each part as it arrives. */
export async function loadAccount(
  client: Client,
  name: string,
  username: string | null,
  update: Update,
  now = Date.now(),
  withLeftOut = false,
): Promise<void> {
  try {
    const [account, viewer] = await Promise.all([getAccount(client, name), getViewer(client)]);
    update((data) => ({ ...data, account, viewer }));
    const { repos, hasMore } = await getRepos(client, account, viewer);
    update((data) => ({ ...data, repos, repoPage: 1, hasMoreRepos: hasMore }));
    if (repos.length === 0) return;

    const findings = loadFindings(client, account, kept(repos, withLeftOut), update);
    // Handled by the await below; this only stops an early "unhandled" report.
    findings.catch(() => undefined);
    let leftOut: Repo[] = [];
    if (hasMore) {
      // Those among the loaded repositories are left out without this.
      leftOut = await getLeftOut(client, account.login).catch((error) => {
        if (isAbort(error)) throw error;
        return [];
      });
      update((data) => ({ ...data, leftOut }));
    }
    const pulls = await getPulls(client, account.login);
    update((data) => ({ ...data, pulls }));
    const issues = await getIssues(client, account.login);
    update((data) => ({ ...data, issues }));
    const signals = await getSignals(client, account.login, username, now);
    update((data) => ({ ...data, signals }));
    await findings;
    // An open pull request can sit in a repository too quiet to be among the first 50.
    const known = new Set([
      ...repos.map((repo) => repo.fullName),
      ...leftOut.map((repo) => repo.fullName),
    ]);
    const missing = [...new Set(pulls.items.map((item) => item.repo))].filter(
      (repo) => !known.has(repo),
    );
    if (hasMore && missing.length > 0) {
      const extra = await getReposByName(client, missing);
      update((data) => ({ ...data, repos: [...data.repos, ...extra] }));
      await loadFindings(client, account, kept(extra, withLeftOut), update);
    }
  } catch (error) {
    if (isAbort(error)) return;
    update((data) => ({ ...data, problem: toProblem(error) }));
  } finally {
    update((data) => ({ ...data, done: true }));
  }
}

export async function loadMoreRepos(
  client: Client,
  current: Dashboard,
  update: Update,
  withLeftOut = false,
) {
  if (!current.account) return;
  const page = current.repoPage + 1;
  const { repos, hasMore } = await getRepos(client, current.account, current.viewer, page);
  const known = new Set(current.repos.map((repo) => repo.id));
  const fresh = repos.filter((repo) => !known.has(repo.id));
  update((data) => ({
    ...data,
    repos: [...data.repos, ...fresh],
    repoPage: page,
    hasMoreRepos: hasMore,
  }));
  await loadFindings(client, current.account, kept(fresh, withLeftOut), update);
}
