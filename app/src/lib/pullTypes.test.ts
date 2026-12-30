import { expect, it } from 'vitest';
import { pull } from '../test/helpers';
import { DEFAULT_TYPES, visiblePulls } from './pullTypes';
import { loadSettings } from './storage';

const labelled = (number: number, name: string, extra = {}) =>
  pull(number, { labels: [{ name, color: 'ededed' }], ...extra });

it('finds release pull requests by any label with the word in it', () => {
  const items = [
    labelled(1, 'autorelease: pending'),
    labelled(2, 'Release'),
    labelled(3, 'bug'),
    pull(4, { title: 'Release the lock' }),
  ];
  expect(visiblePulls(items, DEFAULT_TYPES)).toEqual(items);
  const left = visiblePulls(items, { ...DEFAULT_TYPES, release: false });
  expect(left.map((item) => item.number)).toEqual([3, 4]);
});

it('never hides issues, whatever their labels', () => {
  const issue = labelled(1, 'release', { kind: 'issue' });
  expect(visiblePulls([issue], { ...DEFAULT_TYPES, release: false })).toEqual([issue]);
});

it('keeps the Dependabot choice made before there were more types', () => {
  window.localStorage.setItem('ghod:settings', '{"version":2,"showDependabot":false}');
  expect(loadSettings().showTypes).toEqual({ dependabot: false, release: true });
  expect(loadSettings()).not.toHaveProperty('showDependabot');
});
