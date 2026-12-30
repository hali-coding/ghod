import type { Repo } from '../github/types';
import { countFindings } from './counts';
import { type HealthMap, levelRank } from './health';
import type { Dashboard } from './load';
import { type ShownTypes, visiblePulls } from './pullTypes';

export type RepoSort = 'pulls' | 'pushed' | 'open' | 'findings' | 'health' | 'name';

/**
 * Sorts a copy. Ties go to the most recently pushed.
 * "pulls" puts the most open pull requests first, then the most code scanning findings.
 */
export function sortRepos(
  unsorted: Repo[],
  sort: RepoSort,
  data: Dashboard,
  showTypes: ShownTypes,
  health: HealthMap = {},
): Repo[] {
  const repos = unsorted.toSorted((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''));
  if (sort === 'pushed') return repos;
  if (sort === 'name') return repos.toSorted((a, b) => a.name.localeCompare(b.name));
  if (sort === 'open') return repos.toSorted((a, b) => b.openTotal - a.openTotal);
  if (sort === 'findings') {
    const count = (repo: Repo) => countFindings(data.findings[repo.fullName]).count;
    return repos.toSorted((a, b) => count(b) - count(a));
  }
  if (sort === 'health') {
    const level = (repo: Repo) => levelRank(health[repo.fullName]?.level ?? 'ok');
    const broken = (repo: Repo) =>
      health[repo.fullName]?.checks.filter((check) => check.level !== 'ok').length ?? 0;
    return repos.toSorted((a, b) => level(b) - level(a) || broken(b) - broken(a));
  }
  // Counted from the list itself, so a very large account still sorts by what was read.
  const pulls = new Map<string, number>();
  for (const item of visiblePulls(data.pulls?.items ?? [], showTypes)) {
    pulls.set(item.repo, (pulls.get(item.repo) ?? 0) + 1);
  }
  const code = (repo: Repo) => data.findings[repo.fullName]?.code.findings.length ?? 0;
  return repos.toSorted(
    (a, b) => (pulls.get(b.fullName) ?? 0) - (pulls.get(a.fullName) ?? 0) || code(b) - code(a),
  );
}
