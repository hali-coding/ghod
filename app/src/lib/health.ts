import type { Item, ItemList, OpenFacts, Repo, Unread } from '../github/types';
import { isComplete } from './counts';
import type { Dashboard } from './load';

const DAY = 86_400_000;

/** A branch with a commit in this many days is active. */
export const ACTIVE_DAYS = 30;

/** Each rule is broken above its limit. Critical is twice the limit, and SOS twice that. */
export const RULES = [
  { id: 'pull-age', label: 'Oldest pull request', limit: 30, unit: 'day' },
  { id: 'pulls', label: 'Open pull requests', limit: 25, unit: null },
  { id: 'branch-age', label: 'Oldest branch', limit: 30, unit: 'day' },
  { id: 'branches', label: 'Active branches', limit: 10, unit: null },
  { id: 'issues', label: 'Open issues', limit: 50, unit: null },
  { id: 'issue-age', label: 'Oldest issue', limit: 90, unit: 'day' },
] as const;
export type RuleId = (typeof RULES)[number]['id'];

export const LEVELS = ['ok', 'attention', 'critical', 'sos'] as const;
export type Level = (typeof LEVELS)[number];
const TIMES: [Level, number][] = [
  ['sos', 4],
  ['critical', 2],
  ['attention', 1],
];

export const toLevel = (value: number, limit: number): Level =>
  TIMES.find(([, times]) => value > limit * times)?.[0] ?? 'ok';
export const levelRank = (level: Level) => LEVELS.indexOf(level);

/** Why a rule could not be checked in full. */
export type Gap = 'loading' | 'needs-key' | 'no-access' | 'failed' | 'too-many';

export interface Check {
  id: RuleId;
  label: string;
  unit: 'day' | null;
  /** Null when nothing is known, and when there is nothing to be old. */
  value: number | null;
  /** The limit that was passed, or the first one when none was. */
  limit: number;
  level: Level;
  /** Set when the value is missing or only a lower bound, so 'ok' can't be claimed. */
  gap: Gap | null;
}

export interface Health {
  /** The worst level of any rule. */
  level: Level;
  checks: Check[];
}

interface Fact {
  value: number | null;
  gap: Gap | null;
}
const unknown = (gap: Gap): Fact => ({ value: null, gap });
const known = (value: number | null): Fact => ({ value, gap: null });

const days = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));
const oldest = (dates: string[], now: number) =>
  dates.length > 0 ? Math.max(...dates.map((date) => days(date, now))) : null;

/** Count and age from the lists ghod reads anyway, which hold the newest of the whole account. */
function fromList(
  list: ItemList | null,
  repo: Repo,
  /** Open in this repository when that is known some other way. */
  total: number | null,
  now: number,
  done: boolean,
): { count: Fact; age: Fact } {
  if (total === 0) return { count: known(0), age: known(null) };
  if (!list) {
    const gap = done ? 'failed' : 'loading';
    return { count: total === null ? unknown(gap) : known(total), age: unknown(gap) };
  }
  const own: Item[] = list.items.filter((item) => item.repo === repo.fullName);
  const all = isComplete(list) || (total !== null && own.length >= total);
  // What was read is a lower bound: more can only make it worse.
  const gap = all ? null : 'too-many';
  const age = oldest(
    own.map((item) => item.createdAt),
    now,
  );
  return {
    count: total === null ? { value: own.length, gap } : known(total),
    age: { value: age, gap },
  };
}

/** Checks one repository. Null for an archived one, which nobody is expected to tidy. */
export function checkHealth(
  repo: Repo,
  data: Dashboard,
  hasKey: boolean,
  now: number,
): Health | null {
  if (repo.isArchived) return null;
  const read = data.health[repo.fullName];
  const none = repo.openTotal === 0;

  const open = (
    facts: OpenFacts | Unread | undefined,
    list: ItemList | null,
    total: number | null,
  ) => {
    if (facts && typeof facts !== 'string') {
      const age = facts.oldest === null ? null : days(facts.oldest, now);
      return { count: known(facts.count), age: known(age) };
    }
    // A search leaves out what the key may not read without saying so, which would look like none.
    if (repo.isPrivate && total !== 0) {
      const gap = facts ?? (data.done ? 'failed' : 'loading');
      return { count: unknown(gap), age: unknown(gap) };
    }
    return fromList(list, repo, total, now, data.done);
  };

  const pulls = open(read?.pulls, data.pulls, none ? 0 : null);
  // GitHub's total covers both kinds, so the rest are issues once every pull request is known.
  const issueTotal = none
    ? 0
    : pulls.count.gap === null && pulls.count.value !== null
      ? Math.max(0, repo.openTotal - pulls.count.value)
      : null;
  const issues = open(read?.issues, data.issues, issueTotal);

  let branchAge: Fact;
  let active: Fact;
  if (read && typeof read.branches !== 'string') {
    const { dates, complete } = read.branches;
    const gap = complete ? null : 'too-many';
    branchAge = { value: oldest(dates, now), gap };
    active = { value: dates.filter((date) => days(date, now) <= ACTIVE_DAYS).length, gap };
  } else {
    const gap = !hasKey
      ? 'needs-key'
      : read
        ? (read.branches as Unread)
        : data.done
          ? 'failed'
          : 'loading';
    branchAge = unknown(gap);
    active = unknown(gap);
  }

  const facts: Record<RuleId, Fact> = {
    'pull-age': pulls.age,
    pulls: pulls.count,
    'branch-age': branchAge,
    branches: active,
    issues: issues.count,
    'issue-age': issues.age,
  };
  const checks = RULES.map(({ id, label, limit, unit }): Check => {
    const { value, gap } = facts[id];
    const level = value === null ? 'ok' : toLevel(value, limit);
    const times = TIMES.find(([name]) => name === level)?.[1] ?? 1;
    return { id, label, unit, value, gap, level, limit: limit * times };
  });
  const level = LEVELS[Math.max(...checks.map((check) => levelRank(check.level)))] ?? 'ok';
  return { level, checks };
}

export type HealthMap = Record<string, Health>;

export function checkAll(data: Dashboard, hasKey: boolean, now: number): HealthMap {
  const map: HealthMap = {};
  for (const repo of data.repos) {
    const health = checkHealth(repo, data, hasKey, now);
    if (health) map[repo.fullName] = health;
  }
  return map;
}

/** Whether a rule was left open: not checked, or fine only as far as was read. */
export const isUnchecked = (check: Check) => check.gap !== null && check.level === 'ok';
