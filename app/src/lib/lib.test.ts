import { describe, expect, it } from 'vitest';
import { toAccountName } from '../components/AccountForm';
import { isAccountName, signalQueries } from '../github/api';
import { NOW, pull } from '../test/helpers';
import { matchItem } from './filter';
import { timeAgo } from './format';
import { createKeyUrl, looksLikeKey } from './key';
import { parseRoute, resumeHref, SAMPLE } from './route';
import { forgetKey, loadKey, loadSettings, saveKey } from './storage';

describe('filter', () => {
  it('needs every word, in any field', () => {
    const item = pull(12, { title: 'Fix basket', labels: [{ name: 'bug', color: 'f00' }] });
    expect(matchItem(item, 'BASKET web')).toBe(true);
    expect(matchItem(item, '#12 bug mira')).toBe(true);
    expect(matchItem(item, 'basket api')).toBe(false);
    expect(matchItem(item, '  ')).toBe(true);
  });
});

describe('account names', () => {
  it('reads names, mentions and links', () => {
    expect(toAccountName(' https://github.com/octocat ')).toBe('octocat');
    expect(toAccountName('github.com/orgs/vitejs/repositories')).toBe('vitejs');
    expect(toAccountName('@hali-coding')).toBe('hali-coding');
  });
  it('refuses anything that could change a query or path', () => {
    for (const bad of ['', 'a b', 'a/b', 'a is:closed', '../x', SAMPLE, 'x'.repeat(40)]) {
      expect(isAccountName(bad)).toBe(false);
    }
  });
});

describe('signalQueries', () => {
  it('covers everyone, limited to recent work, without a username', () => {
    const queries = signalQueries('acme', null, NOW);
    expect(Object.keys(queries)).toEqual(['review', 'failing', 'ready', 'stale']);
    expect(queries.review).toContain('review:none created:>=2026-12-13');
    expect(queries.stale).toContain('updated:<2026-11-27');
  });
  it('covers one person with a username', () => {
    const queries = signalQueries('acme', 'mira', NOW);
    expect(queries.review).toContain('review-requested:mira');
    expect(queries.changes).toContain('author:mira review:changes_requested');
  });
});

describe('keys', () => {
  it('fills in a read-only token page', () => {
    const url = new URL(createKeyUrl('acme', ['issues', 'security_events'], 30));
    expect(url.origin + url.pathname).toBe(
      'https://github.com/settings/personal-access-tokens/new',
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      target_name: 'acme',
      expires_in: '30',
      issues: 'read',
      security_events: 'read',
    });
    expect(url.searchParams.has('vulnerability_alerts')).toBe(false);
    expect(url.search).not.toMatch(/write|admin/);
  });
  it('recognises keys and nothing else', () => {
    expect(looksLikeKey(`github_pat_${'a'.repeat(40)}`)).toBe(true);
    expect(looksLikeKey(`ghp_${'a'.repeat(36)}`)).toBe(true);
    expect(looksLikeKey('hunter2')).toBe(false);
  });
  it('keeps a key for the tab unless told to remember it, one per account', () => {
    saveKey('Acme', 'k1', false);
    expect(loadKey('acme')).toBe('k1');
    expect(window.localStorage).toHaveLength(0);
    saveKey('acme', 'k2', true);
    expect(window.sessionStorage).toHaveLength(0);
    expect(loadKey('other')).toBeNull();
    forgetKey('acme');
    expect(loadKey('acme')).toBeNull();
  });
});

describe('routes', () => {
  it('reads views and repositories', () => {
    expect(parseRoute('')).toEqual({ page: 'start' });
    expect(parseRoute('#/acme')).toEqual({ page: 'view', account: 'acme', view: 'pulls' });
    expect(parseRoute('#/acme/todos')).toMatchObject({ view: 'todos' });
    expect(parseRoute('#/acme/repo/web.js')).toEqual({
      page: 'repo',
      account: 'acme',
      repo: 'web.js',
    });
    expect(parseRoute('#/%E0%A4%A')).toEqual({ page: 'start' });
  });
});

it('formats ages', () => {
  expect(timeAgo('2026-12-27T11:59:50Z', NOW)).toBe('just now');
  expect(timeAgo('2026-12-27T09:00:00Z', NOW)).toMatch(/^3\s?h/);
});

it('survives damaged settings', () => {
  window.localStorage.setItem('ghod:settings', '{oops');
  expect(loadSettings().theme).toBe('system');
  window.localStorage.setItem('ghod:settings', '{"lastAccount":"acme","lastPage":null}');
  const { lastAccount, lastPage } = loadSettings();
  expect(resumeHref(lastAccount, lastPage)).toBe('#/acme/pulls');
});
