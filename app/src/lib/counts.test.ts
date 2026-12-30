import { describe, expect, it } from 'vitest';
import { finding, findingsWith, list, pull, repo } from '../test/helpers';
import { countFindings, countRepo } from './counts';
import { DEFAULT_TYPES } from './pullTypes';

const NO_BOTS = { ...DEFAULT_TYPES, dependabot: false };

const bot = { isDependabot: true, author: 'dependabot[bot]' };

describe('countRepo', () => {
  it("splits GitHub's combined total into pull requests and issues", () => {
    const pulls = list([pull(1), pull(2), pull(3, { repo: 'acme/api' })]);
    expect(countRepo(repo('web', { openTotal: 7 }), pulls, DEFAULT_TYPES)).toEqual({
      pulls: 2,
      issues: 5,
      combined: null,
      hidden: 0,
    });
  });

  it('hiding Dependabot lowers the pull requests but never the issues', () => {
    const pulls = list([pull(1), pull(2, bot)]);
    expect(countRepo(repo('web', { openTotal: 4 }), pulls, NO_BOTS)).toMatchObject({
      pulls: 1,
      issues: 2,
      hidden: 1,
    });
  });

  it('keeps the combined total when the pull request list is cut short', () => {
    const counts = countRepo(repo('web', { openTotal: 40 }), list([pull(1)], 743), DEFAULT_TYPES);
    expect(counts).toEqual({ pulls: null, issues: null, combined: 40, hidden: 0 });
  });

  it('treats a partial search the same way', () => {
    expect(
      countRepo(repo('web', { openTotal: 4 }), list([pull(1)], 1, true), DEFAULT_TYPES).combined,
    ).toBe(4);
  });

  it('is unknown, not zero, before the pull requests arrive', () => {
    expect(countRepo(repo('web', { openTotal: 3 }), null, DEFAULT_TYPES).pulls).toBeNull();
  });
});

describe('countFindings', () => {
  it('counts only what could be read', () => {
    const cells = findingsWith(finding())['acme/web'];
    expect(countFindings(cells)).toEqual({ count: 1, known: true, more: false });
  });
  it('is unknown when nothing could be read', () => {
    const cell = { state: 'no-access' as const, findings: [], more: false };
    expect(countFindings({ dependabot: cell, code: cell, secret: cell }).known).toBe(false);
  });
});
