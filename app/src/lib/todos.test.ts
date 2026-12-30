import { describe, expect, it } from 'vitest';
import type { Signals } from '../github/types';
import { finding, findingsWith, list, pull } from '../test/helpers';
import { DEFAULT_TYPES } from './pullTypes';
import { applyChoices, buildTodos, pruneChoices } from './todos';

const NO_BOTS = { ...DEFAULT_TYPES, dependabot: false };
const options = { login: 'acme', showTypes: DEFAULT_TYPES, staleUrl: 'https://github.com/search' };
const build = (signals: Signals, found = {}, extra = {}) =>
  buildTodos(signals, found, { ...options, ...extra });
const PR = 'pr:acme/web#1';

describe('buildTodos', () => {
  it('makes one todo per pull request with every reason', () => {
    const todos = build({ review: list([pull(1)]), failing: list([pull(1), pull(2)]) });
    expect(todos.map((todo) => [todo.id, todo.reasons])).toEqual([
      [PR, ['failing', 'review']],
      ['pr:acme/web#2', ['failing']],
    ]);
  });

  it('follows the Dependabot switch, also for the stale count', () => {
    const bot = pull(1, { isDependabot: true });
    const signals = { review: list([bot]), stale: list([bot, pull(2)]) };
    expect(build(signals)).toHaveLength(2);
    const hidden = build(signals, {}, { showTypes: NO_BOTS });
    expect(hidden.map((todo) => todo.title)).toEqual([
      '1 pull request has had no activity for 30 days',
    ]);
  });

  it("uses GitHub's total for many stale pull requests", () => {
    expect(build({ stale: list([pull(1)], 504) })[0]?.title).toMatch(/^504 pull requests/);
  });

  it('includes critical and high findings only', () => {
    const found = findingsWith(
      finding({ number: 1, severity: 'critical' }),
      finding({ number: 2, severity: 'high' }),
      finding({ number: 3, severity: 'medium' }),
      finding({ number: 4, severity: 'unknown' }),
    );
    expect(build({}, found).map((todo) => todo.reasons[0])).toEqual([
      'finding-critical',
      'finding-high',
    ]);
  });
});

describe('applyChoices', () => {
  const review = build({ review: list([pull(1)]) });

  it('pins priorities, then sorts by reason', () => {
    const todos = build({ review: list([pull(1)]), failing: list([pull(2)]) });
    expect(applyChoices(todos, {}).open.map((todo) => todo.number)).toEqual([2, 1]);
    const pinned = applyChoices(todos, { [PR]: { priority: true } });
    expect(pinned.open.map((todo) => todo.number)).toEqual([1, 2]);
  });

  it('hides an ignored todo while its reasons are the same', () => {
    const result = applyChoices(review, { [PR]: { ignored: { reasons: ['review'] } } });
    expect(result.open).toHaveLength(0);
    expect(result.ignored).toHaveLength(1);
  });

  it('brings it back for a new reason, and says which', () => {
    const both = build({ review: list([pull(1)]), failing: list([pull(1)]) });
    const { open } = applyChoices(both, { [PR]: { ignored: { reasons: ['review'] } } });
    expect(open[0]?.returned).toEqual(['failing']);
  });

  it('stays ignored when one of its reasons goes away', () => {
    const choices = { [PR]: { ignored: { reasons: ['review' as const, 'failing' as const] } } };
    expect(applyChoices(review, choices).open).toHaveLength(0);
  });

  it('brings it back for new commits, but only when both commits are known', () => {
    const choices = { [PR]: { ignored: { reasons: ['review' as const], commit: 'aaa' } } };
    expect(applyChoices(review, choices).open).toHaveLength(0);
    expect(applyChoices(review, choices, { [PR]: 'aaa' }).open).toHaveLength(0);
    expect(applyChoices(review, choices, { [PR]: 'bbb' }).open[0]?.returned).toBe('commits');
  });

  it('brings a finding back when it gets worse, not when it gets milder', () => {
    const id = 'code:acme/web#1';
    const at = (severity: 'high' | 'critical') => build({}, findingsWith(finding({ severity })));
    const high = { [id]: { ignored: { reasons: ['finding-high' as const] } } };
    const critical = { [id]: { ignored: { reasons: ['finding-critical' as const] } } };
    expect(applyChoices(at('critical'), high).open).toHaveLength(1);
    expect(applyChoices(at('high'), critical).open).toHaveLength(0);
  });
});

describe('pruneChoices', () => {
  const choices = { [PR]: { priority: true }, 'code:acme/web#1': { priority: true } };

  it('forgets choices once the pull request or finding is closed', () => {
    expect(pruneChoices(choices, list([]), findingsWith())).toEqual({});
  });
  it('keeps them when the list is incomplete or unreadable', () => {
    expect(pruneChoices(choices, list([], 500), {})).toBe(choices);
    expect(pruneChoices(choices, null, {})).toBe(choices);
  });
  it('keeps them while still open', () => {
    expect(pruneChoices(choices, list([pull(1)]), findingsWith(finding()))).toBe(choices);
  });
});
