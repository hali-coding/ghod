import {
  FINDING_TYPES,
  type FindingCell,
  type FindingType,
  type Item,
  type ItemList,
  type Repo,
} from '../github/types';

export interface RepoCounts {
  /** Open pull requests, honouring the Dependabot switch. Null when not known. */
  pulls: number | null;
  issues: number | null;
  /** Issues and pull requests together, set only when they can't be told apart. */
  combined: number | null;
  /** Dependabot pull requests left out of `pulls`. */
  hidden: number;
}

export const isComplete = (list: ItemList) => !list.partial && list.items.length >= list.total;

export const visiblePulls = (items: Item[], showDependabot: boolean) =>
  showDependabot ? items : items.filter((item) => !item.isDependabot);

/**
 * GitHub reports one total for issues and pull requests. With the full pull request list the
 * two can be separated without a request per repository.
 */
export function countRepo(repo: Repo, pulls: ItemList | null, showDependabot: boolean): RepoCounts {
  if (repo.openTotal === 0) return { pulls: 0, issues: 0, combined: null, hidden: 0 };
  if (!pulls) return { pulls: null, issues: null, combined: null, hidden: 0 };
  if (!isComplete(pulls)) {
    return { pulls: null, issues: null, combined: repo.openTotal, hidden: 0 };
  }
  const own = pulls.items.filter((item) => item.repo === repo.fullName);
  const shown = visiblePulls(own, showDependabot);
  return {
    pulls: shown.length,
    issues: Math.max(0, repo.openTotal - own.length),
    combined: null,
    hidden: own.length - shown.length,
  };
}

/** Sum of the readable findings in one repository, and whether anything was unreadable. */
export function countFindings(cells: Record<FindingType, FindingCell> | undefined) {
  let count = 0;
  let known = false;
  let more = false;
  for (const type of FINDING_TYPES) {
    const cell = cells?.[type];
    if (cell?.state !== 'ok') continue;
    known = true;
    count += cell.findings.length;
    more ||= cell.more;
  }
  return { count, known, more };
}
