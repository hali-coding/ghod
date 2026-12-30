import { isLeftOut } from '../github/api';
import type { ItemList } from '../github/types';
import type { Copies } from './copies';
import { countFindings } from './counts';
import type { Dashboard } from './load';
import { type ShownTypes, visiblePulls } from './pullTypes';
import type { View } from './route';
import type { ForkMarks } from './storage';
import type { Todo } from './todos';

const without = (list: ItemList, names: Set<string>): ItemList => {
  const items = list.items.filter((item) => !names.has(item.repo));
  // Lowering the total by the same amount keeps a complete list complete, and a cut one cut.
  return { ...list, items, total: list.total - (list.items.length - items.length) };
};

/** Repositories whose owner put the topic on them, which ghod leaves out of everything. */
export const leftOutNames = (data: Dashboard) =>
  new Set([
    ...data.leftOut.map((repo) => repo.fullName),
    ...data.repos.filter(isLeftOut).map((repo) => repo.fullName),
  ]);

/** The dashboard with the repositories to leave out among the others, loaded or not. */
export function includeLeftOut(data: Dashboard): Dashboard {
  const known = new Set(data.repos.map((repo) => repo.fullName));
  const extra = data.leftOut.filter((repo) => !known.has(repo.fullName));
  return extra.length > 0 ? { ...data, repos: [...data.repos, ...extra] } : data;
}

/** Copies count as forks everywhere, unless the person decided otherwise. */
export function markForks(data: Dashboard, copies: Copies, marks: ForkMarks): Dashboard {
  const isMarked = (name: string) => marks[name] ?? Boolean(copies[name]);
  if (!data.repos.some((repo) => !repo.isFork && isMarked(repo.fullName))) return data;
  return {
    ...data,
    repos: data.repos.map((repo) =>
      !repo.isFork && isMarked(repo.fullName) ? { ...repo, isFork: true } : repo,
    ),
  };
}

/** Forks among the loaded repositories, plus any found by asking GitHub for the rest. */
export const forkNames = (data: Dashboard, others: string[]) =>
  new Set([...data.repos.filter((repo) => repo.isFork).map((repo) => repo.fullName), ...others]);

/** The same dashboard as if these repositories did not exist. */
export function excludeRepos(data: Dashboard, names: Set<string>): Dashboard {
  if (names.size === 0) return data;
  return {
    ...data,
    repos: data.repos.filter((repo) => !names.has(repo.fullName)),
    pulls: data.pulls && without(data.pulls, names),
    issues: data.issues && without(data.issues, names),
    signals:
      data.signals &&
      Object.fromEntries(
        Object.entries(data.signals).map(([name, list]) => [name, without(list, names)]),
      ),
    findings: Object.fromEntries(
      Object.entries(data.findings).filter(([name]) => !names.has(name)),
    ),
  };
}

/** What forks add to each view. Null when it can't be told, so 0 always means none. */
export type ForkCounts = Record<View, number | null>;

export function countForks(
  data: Dashboard,
  forks: Set<string>,
  openTodos: Todo[],
  options: { showTypes: ShownTypes; allForksKnown: boolean },
): ForkCounts {
  const sure = data.done && options.allForksKnown;
  const inForks = (list: { repo: string | null }[]) =>
    list.filter((one) => one.repo !== null && forks.has(one.repo)).length;
  const count = (value: number, complete: boolean) =>
    value > 0 || (sure && complete) ? value : null;
  const cells = Object.entries(data.findings).filter(([name]) => forks.has(name));
  const findings = cells.map(([, one]) => countFindings(one));
  return {
    repos: count(forks.size, true),
    pulls: count(
      inForks(visiblePulls(data.pulls?.items ?? [], options.showTypes)),
      data.pulls !== null,
    ),
    issues: count(inForks(data.issues?.items ?? []), data.issues !== null),
    findings: count(
      findings.reduce((sum, one) => sum + one.count, 0),
      findings.length === forks.size && findings.every((one) => one.known),
    ),
    todos: count(inForks(openTodos), data.signals !== null),
  };
}
