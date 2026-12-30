import { expect, it, vi } from 'vitest';
import { getForks } from '../github/api';
import { createClient } from '../github/client';
import { fakeGitHub, finding, findingsWith, list, pull, repo } from '../test/helpers';
import type { Copies } from './copies';
import { isComplete } from './counts';
import { countForks, excludeRepos, forkNames, markForks } from './forks';
import { EMPTY } from './load';
import { DEFAULT_TYPES } from './pullTypes';

const mine = pull(1);
const forked = pull(2, { repo: 'acme/vite' });
const data = {
  ...EMPTY,
  repos: [repo('web'), repo('vite', { isFork: true })],
  pulls: list([mine, forked]),
  issues: list([forked], 200),
  signals: { review: list([mine, forked]) },
  findings: findingsWith(finding()),
};

it('removes forks from every part of the dashboard', () => {
  const result = excludeRepos(data, forkNames(data, []));
  expect(result.repos.map((one) => one.name)).toEqual(['web']);
  expect(result.pulls?.items).toEqual([mine]);
  expect(result.signals?.review?.items).toEqual([mine]);
  expect(result.findings).toHaveProperty(['acme/web']);
  const all = excludeRepos(data, new Set(['acme/web']));
  expect(all.findings).toEqual({});
});

it('keeps complete lists complete and cut ones cut, so counts stay right', () => {
  const result = excludeRepos(data, forkNames(data, []));
  expect(result.pulls && isComplete(result.pulls)).toBe(true);
  expect(result.issues && isComplete(result.issues)).toBe(false);
  expect(result.issues?.total).toBe(199);
});

it('also removes work in forks that are not loaded', () => {
  const partial = { ...data, repos: [repo('web')] };
  expect(excludeRepos(partial, forkNames(partial, [])).pulls?.items).toHaveLength(2);
  expect(excludeRepos(partial, forkNames(partial, ['acme/vite'])).pulls?.items).toEqual([mine]);
});

it('asks GitHub for all forks, page by page', async () => {
  const github = fakeGitHub((url) => ({
    body: { total_count: 2, items: [{ full_name: `acme/f${url.searchParams.get('page')}` }] },
  }));
  vi.stubGlobal('fetch', github.fetch);
  expect(await getForks(createClient(), 'acme')).toEqual(['acme/f1', 'acme/f2']);
  expect(github.calls[0]?.url.searchParams.get('q')).toBe('user:acme fork:only');
});

it('counts what forks add to each view, and says 0 only when sure', () => {
  const forks = forkNames(data, []);
  const known = { showTypes: DEFAULT_TYPES, allForksKnown: true };
  const done = { ...data, done: true };
  expect(countForks(done, forks, [], known)).toMatchObject({
    repos: 1,
    pulls: 1,
    issues: 1,
    todos: 0,
  });
  const none = { ...done, pulls: list([mine]) };
  expect(countForks(none, forks, [], known).pulls).toBe(0);
  expect(countForks(none, forks, [], { ...known, allForksKnown: false }).pulls).toBeNull();
  expect(countForks({ ...none, pulls: null }, forks, [], known).pulls).toBeNull();
  // Findings nobody could read are not "none".
  const unread = findingsWith(finding())['acme/web'];
  expect(unread).toBeDefined();
  const closed = Object.fromEntries(
    Object.entries(unread ?? {}).map(([type, cell]) => [type, { ...cell, state: 'needs-key' }]),
  );
  const blocked = { ...done, findings: { 'acme/vite': closed } } as unknown as typeof done;
  expect(countForks(blocked, forks, [], known).findings).toBeNull();
});

it('lets a choice made by hand win over a detected copy', () => {
  const isFork = (copies: Copies, marks: Record<string, boolean>) =>
    markForks(data, copies, marks).repos.map((one) => one.isFork);
  expect(isFork({ 'acme/web': 'up/web' }, {})).toEqual([true, true]);
  expect(isFork({ 'acme/web': 'up/web' }, { 'acme/web': false })).toEqual([false, true]);
  expect(isFork({ 'acme/web': null }, { 'acme/web': true })).toEqual([true, true]);
});
