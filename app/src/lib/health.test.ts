import { describe, expect, it } from 'vitest';
import type { HealthFacts } from '../github/types';
import { list, NOW, pull, repo } from '../test/helpers';
import { checkAll, checkHealth, isUnchecked, type RuleId, toLevel } from './health';
import { EMPTY } from './load';
import { DEFAULT_TYPES } from './pullTypes';
import { sortRepos } from './sort';

const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const facts = (extra: Partial<HealthFacts> = {}): HealthFacts => ({
  pulls: { count: 0, oldest: null },
  issues: { count: 0, oldest: null },
  branches: { dates: [], complete: true },
  ...extra,
});
const web = repo('web', { openTotal: 5 });
const withKey = (extra: Partial<HealthFacts>) =>
  checkHealth(web, { ...EMPTY, done: true, health: { 'acme/web': facts(extra) } }, true, NOW);
const rule = (health: ReturnType<typeof checkHealth>, id: RuleId) =>
  health?.checks.find((check) => check.id === id);

it('is broken above a limit, not at it, and doubles twice', () => {
  expect([30, 31, 60, 61, 120, 121].map((value) => toLevel(value, 30))).toEqual([
    'ok',
    'attention',
    'attention',
    'critical',
    'critical',
    'sos',
  ]);
});

describe('with a key', () => {
  it.each<[RuleId, Partial<HealthFacts>, Partial<HealthFacts>]>([
    [
      'pull-age',
      { pulls: { count: 1, oldest: ago(30) } },
      { pulls: { count: 1, oldest: ago(31) } },
    ],
    ['pulls', { pulls: { count: 25, oldest: ago(1) } }, { pulls: { count: 26, oldest: ago(1) } }],
    [
      'issues',
      { issues: { count: 50, oldest: ago(1) } },
      { issues: { count: 51, oldest: ago(1) } },
    ],
    [
      'issue-age',
      { issues: { count: 1, oldest: ago(90) } },
      { issues: { count: 1, oldest: ago(91) } },
    ],
    [
      'branch-age',
      { branches: { dates: [ago(30)], complete: true } },
      { branches: { dates: [ago(31)], complete: true } },
    ],
    [
      'branches',
      { branches: { dates: Array(10).fill(ago(2)), complete: true } },
      { branches: { dates: Array(11).fill(ago(2)), complete: true } },
    ],
  ])('checks %s', (id, fine, broken) => {
    expect(withKey(fine)?.level).toBe('ok');
    const health = withKey(broken);
    expect(health?.level).toBe('attention');
    expect(health?.checks.filter((check) => check.level !== 'ok').map((one) => one.id)).toEqual([
      id,
    ]);
  });

  it('takes the worst level, and counts only recent branches as active', () => {
    const dates = [...Array(10).fill(ago(1)), ago(200)];
    const health = withKey({
      pulls: { count: 1, oldest: ago(40) },
      branches: { dates, complete: true },
    });
    expect(health?.level).toBe('sos');
    expect(rule(health, 'branches')?.value).toBe(10);
    expect(rule(health, 'branch-age')?.limit).toBe(120);
  });

  it('does not call branches fine when they could not be read, or not all of them', () => {
    const refused = rule(withKey({ branches: 'no-access' }), 'branches');
    expect(refused).toMatchObject({ value: null, gap: 'no-access' });
    const some = rule(withKey({ branches: { dates: [ago(1)], complete: false } }), 'branches');
    expect(some && isUnchecked(some)).toBe(true);
  });
});

describe('with a key that lacks access', () => {
  const data = { ...EMPTY, done: true, pulls: list([]), issues: list([]) };
  const hidden = repo('web', { openTotal: 3, isPrivate: true });

  it('does not take an empty search for no pull requests or issues', () => {
    const health = { 'acme/web': facts({ pulls: 'no-access', issues: 'failed' }) };
    const result = checkHealth(hidden, { ...data, health }, true, NOW);
    expect(rule(result, 'pulls')).toMatchObject({ value: null, gap: 'no-access' });
    expect(rule(result, 'pull-age')).toMatchObject({ value: null, gap: 'no-access' });
    expect(rule(result, 'issues')).toMatchObject({ value: null, gap: 'failed' });
    // Nothing at all was reported, such as after the limit ran out.
    expect(rule(checkHealth(hidden, data, true, NOW), 'pulls')?.gap).toBe('failed');
  });

  it('still uses the lists for a public repository', () => {
    const health = { 'acme/web': facts({ pulls: 'failed', issues: 'failed' }) };
    const result = checkHealth(web, { ...data, health }, true, NOW);
    expect(rule(result, 'pulls')).toMatchObject({ value: 0, gap: null });
    expect(rule(result, 'issues')).toMatchObject({ value: 5, gap: null });
  });
});

describe('without a key', () => {
  const issue = (number: number, days: number) =>
    pull(number, { kind: 'issue', createdAt: ago(days) });

  it('checks pull requests and issues from the lists, and says branches need a key', () => {
    const data = {
      ...EMPTY,
      done: true,
      pulls: list([pull(1, { createdAt: ago(45), isDependabot: true })]),
      issues: list([issue(2, 5), issue(3, 200)]),
    };
    const health = checkHealth(repo('web', { openTotal: 3 }), data, false, NOW);
    expect(rule(health, 'pull-age')).toMatchObject({ value: 45, level: 'attention', gap: null });
    expect(rule(health, 'issues')).toMatchObject({ value: 2, gap: null });
    expect(rule(health, 'issue-age')).toMatchObject({ value: 200, level: 'critical' });
    expect(rule(health, 'branch-age')).toMatchObject({ value: null, gap: 'needs-key' });
  });

  it('treats a cut list as a lower bound', () => {
    const data = {
      ...EMPTY,
      done: true,
      pulls: list([]),
      issues: list([issue(1, 10)], 400),
    };
    const age = rule(checkHealth(web, data, false, NOW), 'issue-age');
    expect(age).toMatchObject({ value: 10, level: 'ok', gap: 'too-many' });
    // All of a small repository's issues can be in a list that is cut elsewhere.
    const small = repo('web', { openTotal: 1 });
    expect(rule(checkHealth(small, data, false, NOW), 'issue-age')?.gap).toBeNull();
  });

  it('claims nothing while lists are loading', () => {
    expect(rule(checkHealth(web, EMPTY, false, NOW), 'pulls')?.gap).toBe('loading');
  });
});

it('skips archived repositories and sorts the worst first', () => {
  const repos = [repo('fine'), repo('bad'), repo('worse'), repo('old', { isArchived: true })];
  const data = {
    ...EMPTY,
    repos,
    done: true,
    health: {
      'acme/fine': facts(),
      'acme/bad': facts({ pulls: { count: 30, oldest: ago(1) } }),
      'acme/worse': facts({ pulls: { count: 60, oldest: ago(1) } }),
    },
  };
  const health = checkAll(data, true, NOW);
  expect(health['acme/old']).toBeUndefined();
  const names = sortRepos(repos, 'health', data, DEFAULT_TYPES, health).map((one) => one.name);
  expect(names).toEqual(['worse', 'bad', 'fine', 'old']);
});
