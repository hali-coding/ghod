import { describe, expect, it, vi } from 'vitest';
import { type Dashboard, EMPTY, loadAccount, loadMoreRepos } from '../lib/load';
import {
  fakeGitHub,
  type Handler,
  NOW,
  rawAccount,
  rawItem,
  rawRepo,
  repo,
  searchReply,
} from '../test/helpers';
import { getPulls, getRepos } from './api';
import { createClient, GitHubError, RateLimitError } from './client';
import { getFindings, refusalState, toFinding } from './findings';
import type { Account, FindingsByRepo } from './types';

function use(handler: Handler) {
  const github = fakeGitHub(handler);
  vi.stubGlobal('fetch', github.fetch);
  return github;
}
const org: Account = {
  login: 'acme',
  name: null,
  kind: 'Organization',
  avatarUrl: '',
  url: '',
  publicRepos: 2,
};
const user: Account = { ...org, kind: 'User' };
const limitHeaders = (remaining: number, reset = NOW / 1000 + 30) => ({
  'x-ratelimit-limit': '10',
  'x-ratelimit-remaining': String(remaining),
  'x-ratelimit-reset': String(reset),
});

async function load(token: string | null = null) {
  let data: Dashboard = EMPTY;
  const client = createClient({ token, now: () => NOW, sleep: async () => undefined });
  await loadAccount(client, 'acme', null, (change) => (data = change(data)), NOW);
  return data;
}

describe('client', () => {
  it('sends the key only when there is one', async () => {
    const github = use(() => ({ body: {} }));
    await createClient().get('/a');
    await createClient({ token: 'secret' }).get('/b');
    const headers = github.calls.map((call) => call.init.headers as Record<string, string>);
    expect(headers[0]).not.toHaveProperty('Authorization');
    expect(headers[1]?.Authorization).toBe('Bearer secret');
    expect(github.calls.every((call) => call.url.origin === 'https://api.github.com')).toBe(true);
  });

  it('tells a used-up limit from a refusal', async () => {
    use((url) =>
      url.pathname === '/limited'
        ? { status: 403, headers: limitHeaders(0) }
        : { status: 403, body: { message: 'Resource not accessible' }, headers: limitHeaders(5) },
    );
    await expect(createClient().get('/limited')).rejects.toBeInstanceOf(RateLimitError);
    const refused = await createClient()
      .get('/refused')
      .catch((error) => error);
    expect(refused).toBeInstanceOf(GitHubError);
    expect(refused).not.toBeInstanceOf(RateLimitError);
  });

  it('waits for the search limit instead of failing', async () => {
    const github = use(() => ({
      body: {},
      headers: limitHeaders(github.calls.length === 1 ? 0 : 9),
    }));
    const sleep = vi.fn(async () => undefined);
    const waits: (number | null)[] = [];
    const client = createClient({ now: () => NOW, sleep, onWait: (until) => waits.push(until) });
    await Promise.all([client.search('/search/issues?q=a'), client.search('/search/issues?q=b')]);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(31_000);
    expect(waits).toEqual([NOW + 31_000, null]);
  });

  it('gives up when the wait would be long', async () => {
    use(() => ({ status: 403, headers: limitHeaders(0, NOW / 1000 + 3000) }));
    const client = createClient({ now: () => NOW, sleep: async () => undefined });
    await expect(client.search('/search/issues')).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('reading an account', () => {
  it('reads all public data in two requests and six searches', async () => {
    const github = use((url) => {
      if (url.pathname === '/users/acme') return { body: rawAccount() };
      if (url.pathname === '/orgs/acme/repos') return { body: [rawRepo('web', 3), rawRepo('api')] };
      if (url.pathname === '/search/issues') return searchReply([rawItem(1)]);
      return undefined;
    });
    const data = await load();
    expect(github.paths().filter((path) => path === '/search/issues')).toHaveLength(6);
    expect(github.paths()).toHaveLength(8);
    expect(data.problem).toBeNull();
    expect(data.repos).toHaveLength(2);
    expect(data.pulls?.items[0]).toMatchObject({ kind: 'pr', repo: 'acme/web' });
    expect(data.findings['acme/web']?.secret.state).toBe('needs-key');
  });

  it('adds repositories that have open pull requests but are not among the first 50', async () => {
    const github = use((url) => {
      if (url.pathname === '/users/acme') return { body: rawAccount() };
      if (url.pathname === '/orgs/acme/repos')
        return { body: [rawRepo('busy')], headers: { link: '<x>; rel="next"' } };
      if (url.searchParams.get('q')?.includes('topic:'))
        return { body: { total_count: 0, items: [] } };
      if (url.pathname === '/search/repositories')
        return { body: { total_count: 1, items: [rawRepo('web', 1)] } };
      return searchReply([rawItem(1), rawItem(2)]);
    });
    const data = await load();
    expect(data.repos.map((one) => one.name)).toEqual(['busy', 'web']);
    expect(data.findings['acme/web']?.code.state).toBe('needs-key');
    const asked = github.calls.filter((call) => call.url.pathname === '/search/repositories');
    expect(asked.map((call) => call.url.searchParams.get('q'))).toEqual([
      'user:acme topic:noghod fork:true',
      'repo:acme/web fork:true',
    ]);
  });

  it('stops after the repository list when there is nothing to read', async () => {
    const github = use((url) => {
      if (url.pathname === '/users/acme') return { body: rawAccount('acme', 'User', 0) };
      if (url.pathname === '/users/acme/repos') return { body: [] };
      return undefined;
    });
    const data = await load();
    expect(github.calls).toHaveLength(2);
    expect(data).toMatchObject({ problem: null, done: true, repos: [] });
  });

  it.each([
    [404, 'not-found'],
    [401, 'bad-key'],
    [500, 'other'],
  ])('reports status %i as %s', async (status, kind) => {
    use(() => ({ status, body: { message: 'x' } }));
    expect((await load()).problem?.kind).toBe(kind);
  });

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    expect((await load()).problem).toEqual({ kind: 'offline' });
  });

  it("asks for private repositories only on the key owner's own account", async () => {
    const github = use(() => ({ body: [] }));
    const client = createClient({ token: 'k' });
    await getRepos(client, user, 'ACME');
    await getRepos(client, user, 'someone-else');
    await getRepos(client, org, 'someone-else');
    expect(github.paths()).toEqual(['/user/repos', '/users/acme/repos', '/orgs/acme/repos']);
  });

  it('reads at most three pages of pull requests and drops repeats', async () => {
    const github = use((url) => {
      const page = Number(url.searchParams.get('page'));
      return searchReply([rawItem(page), rawItem(page + 1)], 743);
    });
    const pulls = await getPulls(createClient(), 'acme');
    expect(github.calls).toHaveLength(3);
    expect(pulls.items.map((item) => item.number)).toEqual([1, 2, 3, 4]);
    expect(pulls.total).toBe(743);
  });

  it('adds the next page of repositories without repeating any', async () => {
    use(() => ({ body: [rawRepo('web'), rawRepo('second')] }));
    let data: Dashboard = { ...EMPTY, account: org, repos: [repo('web')], repoPage: 1 };
    await loadMoreRepos(createClient(), data, (change) => (data = change(data)));
    expect(data.repos.map((one) => one.name)).toEqual(['web', 'second']);
    expect(data.repoPage).toBe(2);
  });
});

describe('security findings', () => {
  const collect = async (account: Account, repos = [repo('web')]) => {
    const all: FindingsByRepo = {};
    await getFindings(createClient({ token: 'k' }), account, repos, (cells) => {
      for (const [name, value] of Object.entries(cells))
        all[name] = { ...all[name], ...value } as never;
    });
    return all;
  };

  it('never keeps a secret value, and asks GitHub to leave it out', async () => {
    const leaked = 'sk_live_DO_NOT_SHOW';
    const github = use((url) =>
      url.pathname.endsWith('secret-scanning/alerts')
        ? {
            body: [
              {
                number: 1,
                html_url: 'x',
                created_at: 'y',
                secret_type_display_name: 'Stripe key',
                secret: leaked,
              },
            ],
          }
        : { body: [] },
    );
    const all = await collect(user);
    expect(all['acme/web']?.secret.findings[0]?.title).toBe('Stripe key');
    expect(JSON.stringify(all)).not.toContain(leaked);
    const asked = github.calls.filter((call) => call.url.pathname.includes('secret-scanning'));
    expect(asked.every((call) => call.url.searchParams.get('hide_secret') === 'true')).toBe(true);
  });

  it.each([
    [403, 'Dependabot alerts are disabled for this repository.', 'off'],
    [403, 'Code Security must be enabled for this repository to use code scanning.', 'off'],
    [404, 'no analysis found', 'off'],
    [404, 'Secret scanning is disabled on this repository.', 'off'],
    [403, 'Resource not accessible by personal access token', 'no-access'],
    [404, 'Not Found', 'off-or-no-access'],
    [503, '', 'error'],
  ])('reads %i "%s" as %s', (status, message, state) => {
    expect(refusalState(new GitHubError(status, message))).toBe(state);
  });

  it('shows a refusal as a state, not as zero findings', async () => {
    use(() => ({ status: 404, body: { message: 'Not Found' } }));
    expect((await collect(user))['acme/web']?.code).toEqual({
      state: 'off-or-no-access',
      findings: [],
      more: false,
    });
  });

  it('asks each repository when the organization list is refused', async () => {
    const github = use((url) =>
      url.pathname.startsWith('/orgs/') ? { status: 403, body: {} } : { body: [] },
    );
    expect((await collect(org))['acme/web']?.dependabot.state).toBe('ok');
    expect(github.paths()).toContain('/repos/acme/web/dependabot/alerts');
  });

  it('uses the organization list, and still checks repositories it does not mention', async () => {
    const alert = {
      number: 3,
      html_url: 'x',
      created_at: 'y',
      repository: { full_name: 'acme/web' },
      rule: { description: 'Bad', security_severity_level: 'critical' },
    };
    const github = use((url) => {
      if (url.pathname === '/orgs/acme/code-scanning/alerts') return { body: [alert] };
      if (url.pathname.startsWith('/orgs/')) return { body: [] };
      return { status: 404, body: { message: 'no analysis found' } };
    });
    const all = await collect(org, [repo('web'), repo('api')]);
    expect(all['acme/web']?.code.findings).toHaveLength(1);
    expect(all['acme/api']?.code.state).toBe('off');
    expect(github.paths()).not.toContain('/repos/acme/web/code-scanning/alerts');
  });

  it("spends no requests on someone else's repositories", async () => {
    const github = use(() => ({ body: [] }));
    const all = await collect(user, [repo('web', { canPush: false })]);
    expect(github.calls).toHaveLength(0);
    expect(all['acme/web']?.code.state).toBe('no-access');
  });

  it('stops showing "loading" when the limit runs out part way', async () => {
    use((url) => {
      if (url.pathname === '/users/acme') return { body: rawAccount('acme', 'User') };
      if (url.pathname === '/user') return { body: { login: 'acme' } };
      if (url.pathname === '/user/repos') return { body: [rawRepo('web')] };
      if (url.pathname === '/search/issues') return searchReply([]);
      return { status: 403, headers: limitHeaders(0) };
    });
    const data = await load('k');
    expect(data.findings['acme/web']?.code.state).toBe('error');
    expect(data.problem?.kind).toBe('limit');
  });

  it('maps severities from each source', () => {
    const base = { number: 1, html_url: '', created_at: '' };
    expect(toFinding('code', { ...base, rule: { severity: 'error' } }, 'a/b').severity).toBe(
      'high',
    );
    expect(
      toFinding('dependabot', { ...base, security_advisory: { severity: 'moderate' } }, 'a/b')
        .severity,
    ).toBe('medium');
    expect(toFinding('code', { ...base, rule: { severity: 'none' } }, 'a/b').severity).toBe(
      'unknown',
    );
  });
});
