import { expect, it } from 'vitest';
import { nameQuery } from '../github/api';
import { repo } from '../test/helpers';
import { findOriginal, readOriginals, searchGroups } from './copies';

const description = 'Terraform provider plugin for proxmox';
const mine = repo('tool', { description, stars: 1, createdAt: '2026-08-07T00:00:00Z' });
const original = repo('Tool', {
  fullName: 'upstream/Tool',
  description: ` ${description.toUpperCase()} `,
  stars: 2969,
  createdAt: '2017-02-09T00:00:00Z',
});

it('recognises a copy by name and description, and picks the best known original', () => {
  const lesser = { ...original, fullName: 'other/tool', stars: 32 };
  expect(findOriginal(mine, [lesser, original])).toBe('upstream/Tool');
});

it.each([
  ['another name', { name: 'tool-kt' }],
  ['another description', { description: 'Terraform provider for proxmox VE' }],
  ['few stars', { stars: 9 }],
  ['a newer repository', { createdAt: '2026-09-01T00:00:00Z' }],
  ['the same owner', { fullName: 'Acme/tool' }],
])('does not take %s for the original', (_, change) => {
  expect(findOriginal(mine, [{ ...original, ...change }])).toBeNull();
});

it('never matches a better known, briefly described, private or forked repository', () => {
  expect(findOriginal({ ...mine, stars: 5000 }, [original])).toBeNull();
  const brief = { description: 'My own dotfiles' };
  expect(findOriginal({ ...mine, ...brief }, [{ ...original, ...brief }])).toBeNull();
  expect(findOriginal({ ...mine, isPrivate: true }, [original])).toBeNull();
  expect(findOriginal({ ...mine, isFork: true }, [original])).toBeNull();
});

it('remembers "no original" only when the search was complete', () => {
  const other = repo('other', { description });
  expect(readOriginals([mine, other], [original], false)).toEqual({
    'acme/tool': 'upstream/Tool',
    'acme/other': null,
  });
  expect(readOriginals([mine, other], [original], true)).toEqual({ 'acme/tool': 'upstream/Tool' });
});

it('fits every group in one search, open work first', () => {
  const names = Array.from({ length: 13 }, (_, index) => `repo-${index}`);
  const groups = searchGroups(
    names.map((name) => repo(name, { openTotal: name === 'repo-9' ? 1 : 0 })),
  );
  expect(groups.map((group) => group.length)).toEqual([6, 6, 1]);
  expect(groups[0]?.[0]?.name).toBe('repo-9');
  const long = searchGroups(['a', 'b', 'c'].map((name) => repo(name.repeat(100))));
  expect(long.map((group) => group.length)).toEqual([2, 1]);
  for (const group of long)
    expect(nameQuery(group.map((one) => one.name)).length).toBeLessThan(256);
});
