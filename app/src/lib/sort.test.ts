import { expect, it } from 'vitest';
import type { FindingCell } from '../github/types';
import { finding, list, pull, repo } from '../test/helpers';
import { EMPTY } from './load';
import { DEFAULT_TYPES, type ShownTypes } from './pullTypes';
import { sortRepos } from './sort';

const cell = (count: number): FindingCell => ({
  state: 'ok',
  findings: Array.from({ length: count }, (_, number) => finding({ number })),
  more: false,
});
const cells = (code: number, dependabot = 0) => ({
  code: cell(code),
  dependabot: cell(dependabot),
  secret: cell(0),
});
const repos = ['quiet', 'scanned', 'busy', 'bots', 'idle'].map((name) => repo(name));
const data = {
  ...EMPTY,
  repos,
  pulls: list([
    pull(1, { repo: 'acme/busy' }),
    pull(2, { repo: 'acme/busy' }),
    pull(3, { repo: 'acme/bots', isDependabot: true }),
  ]),
  // Dependabot alerts must not count as code scanning.
  findings: { 'acme/scanned': cells(2), 'acme/bots': cells(1), 'acme/idle': cells(0, 9) },
};
const names = (showTypes: ShownTypes) =>
  sortRepos(repos, 'pulls', data, showTypes).map((one) => one.name);

it('sorts by open pull requests, then code scanning, then recent activity', () => {
  expect(names(DEFAULT_TYPES)).toEqual(['busy', 'bots', 'scanned', 'quiet', 'idle']);
});

it('follows the Dependabot switch', () => {
  expect(names({ ...DEFAULT_TYPES, dependabot: false })).toEqual([
    'busy',
    'scanned',
    'bots',
    'quiet',
    'idle',
  ]);
});

it('keeps the most recent first until pull requests arrive, and changes nothing in place', () => {
  const early = { ...EMPTY, repos };
  expect(sortRepos(repos, 'pulls', early, DEFAULT_TYPES)).toEqual(repos);
  sortRepos(repos, 'name', data, DEFAULT_TYPES);
  expect(repos[0]?.name).toBe('quiet');
});
