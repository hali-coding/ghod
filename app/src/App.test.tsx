import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { App } from './App';
import { SAMPLE } from './lib/route';
import { loadSettings } from './lib/storage';
import {
  fakeGitHub,
  type Handler,
  rawAccount,
  rawItem,
  rawRepo,
  searchReply,
} from './test/helpers';

const KEY = `github_pat_${'a'.repeat(40)}`;

async function open(path: string) {
  window.location.hash = path;
  render(<App />);
  await act(async () => undefined);
  return userEvent.setup();
}
function use(handler: Handler) {
  const github = fakeGitHub(handler);
  vi.stubGlobal('fetch', github.fetch);
  return github;
}
const openShow = (person: ReturnType<typeof userEvent.setup>) =>
  person.click(screen.getByRole('button', { name: /^Show/ }));
const showForks = () =>
  window.localStorage.setItem('ghod:settings', '{"version":2,"showForks":true}');
const go = async (hash: string) => {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
};

it('opens an account from the start page', async () => {
  use((url) => (url.pathname === '/users/acme' ? { body: rawAccount() } : { body: [] }));
  const person = await open('');
  await person.type(screen.getByLabelText('GitHub user or organization'), 'github.com/acme{Enter}');
  expect(window.location.hash).toBe('#/acme/pulls');
});

const acme = () =>
  use((url) => {
    if (url.pathname.startsWith('/users/') && !url.pathname.endsWith('/repos'))
      return { body: rawAccount(url.pathname.split('/')[2]) };
    if (url.pathname.endsWith('/repos')) return { body: [rawRepo('web')] };
    return searchReply([]);
  });
const address = () => waitFor(() => expect(window.location.hash).not.toBe(''));

it('carries on with the page last used, without the start page', async () => {
  acme();
  await open('#/acme/repo/web');
  await waitFor(() => expect(loadSettings().lastPage).toBe('#/acme/repo/web'));
  cleanup();
  await open('');
  await address();
  expect(window.location.hash).toBe('#/acme/repo/web');
  expect(await screen.findByRole('heading', { level: 1, name: /web/ })).toBeDefined();
  expect(screen.queryByLabelText('GitHub user or organization')).toBeNull();
});

it('carries on after an update from a version that saved only the account', async () => {
  acme();
  window.localStorage.setItem('ghod:settings', '{"version":2,"lastAccount":"acme"}');
  await open('');
  await address();
  expect(window.location.hash).toBe('#/acme/pulls');
});

it('names the account or repository in the browser tab', async () => {
  acme();
  await open('#/acme/repos');
  expect(document.title).toBe('ghod (acme)');
  await go('#/acme/repo/web');
  expect(document.title).toBe('ghod (web)');
  await go('#/acme/issues');
  expect(document.title).toBe('ghod (acme)');
});

it('does not carry on with sample data', async () => {
  await open(`#/${SAMPLE}/todos`);
  cleanup();
  await open('');
  expect(screen.getByLabelText('GitHub user or organization')).toBeDefined();
});

it('opens another account from the header', async () => {
  acme();
  const person = await open('#/acme/repos');
  expect(screen.queryByLabelText('GitHub user or organization')).toBeNull();
  await person.click(screen.getByRole('button', { name: 'Open another account' }));
  await person.type(screen.getByLabelText('GitHub user or organization'), 'vitejs{Enter}');
  expect(window.location.hash).toBe('#/vitejs/pulls');
  await waitFor(() => expect(loadSettings().lastAccount).toBe('vitejs'));
  expect(screen.queryByLabelText('GitHub user or organization')).toBeNull();
});

it('says how many requests are left in Settings, and in the header only when few are', async () => {
  let remaining = '4000';
  use((url) => {
    const headers = {
      'x-ratelimit-resource': 'core',
      'x-ratelimit-limit': '5000',
      'x-ratelimit-remaining': remaining,
      'x-ratelimit-reset': '1900000000',
    };
    if (url.pathname === '/users/acme') return { body: rawAccount(), headers };
    if (url.pathname.endsWith('/repos')) return { body: [rawRepo('web')], headers };
    return searchReply([]);
  });
  const person = await open('#/acme/repos');
  await screen.findByRole('link', { name: 'web' });
  expect(screen.queryByText(/requests left/)).toBeNull();
  await person.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByText(/^4,000 of 5,000 GitHub requests left/)).toBeDefined();
  await person.click(screen.getByRole('button', { name: 'Close' }));
  remaining = '499';
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveProperty('disabled', false),
  );
  await person.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByText('499 of 5,000 requests left')).toBeDefined();
});

it('starts on pull requests and lets types be hidden under Show', async () => {
  const person = await open(`#/${SAMPLE}`);
  expect(screen.getByRole('heading', { name: 'Newest pull requests' })).toBeDefined();
  expect(screen.getByText('Bump vite from 8.4.4 to 8.4.6')).toBeDefined();
  expect(screen.getByText('1 hidden')).toBeDefined();
  await openShow(person);
  await person.click(screen.getByRole('switch', { name: /Dependabot/ }));
  expect(screen.queryByText('Bump vite from 8.4.4 to 8.4.6')).toBeNull();
  // The fork's pull request is hidden at first.
  expect(screen.getByText('3 hidden')).toBeDefined();
  await person.click(screen.getByRole('switch', { name: /Release PRs/ }));
  expect(screen.queryByText('chore(main): release 2.4.0')).toBeNull();
  expect(screen.getByText('4 hidden')).toBeDefined();
  expect(screen.getByRole('link', { name: /^Pull requests/ }).textContent).toBe('Pull requests10');
  expect(loadSettings().showTypes).toEqual({ dependabot: false, release: false });

  await person.keyboard('{Escape}');
  expect(screen.queryByRole('switch')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Show/ }));
  await openShow(person);
  await person.click(screen.getByRole('heading', { name: 'Newest pull requests' }));
  expect(screen.queryByRole('switch')).toBeNull();
});

it('ignores, restores and prioritises a todo, and remembers it', async () => {
  const person = await open(`#/${SAMPLE}/todos`);
  const title = 'Explain refund states';
  await person.click(screen.getByRole('button', { name: `Ignore: ${title}` }));
  expect(screen.getByText('1 ignored todo')).toBeDefined();
  expect(window.localStorage.getItem(`ghod:choices:${SAMPLE}`)).toContain('ignored');

  await person.click(screen.getByRole('button', { name: `Restore: ${title}`, hidden: true }));
  await person.click(screen.getByRole('button', { name: `Priority: ${title}` }));
  const first = screen.getAllByRole('listitem')[0] as HTMLElement;
  expect(within(first).getByText(title)).toBeDefined();
});

it('shows why a finding count is missing', async () => {
  await open(`#/${SAMPLE}/repos`);
  const infra = screen.getByRole('link', { name: 'infra' }).closest('li') as HTMLElement;
  expect(within(infra).getByText('Off')).toBeDefined();
  expect(within(infra).getByText('No access')).toBeDefined();
});

it('drills into a repository', async () => {
  await open(`#/${SAMPLE}/repo/ios-app`);
  expect(screen.getByRole('heading', { level: 1, name: /ios-app/ })).toBeDefined();
  expect(screen.getAllByText('Stripe API Key').length).toBeGreaterThan(0);
  expect(screen.queryByText('Add high contrast theme')).toBeNull();
});

it('says what is known when an account does not exist', async () => {
  use(() => ({ status: 404, body: { message: 'Not Found' } }));
  await open('#/nobody');
  expect(await screen.findByText('GitHub shows no public account called nobody')).toBeDefined();
});

it('says when there are no public repositories, without claiming they are private', async () => {
  use((url) =>
    url.pathname === '/users/acme' ? { body: rawAccount('acme', 'Organization', 0) } : { body: [] },
  );
  await open('#/acme');
  expect(await screen.findByText('acme has no public repositories ghod can read')).toBeDefined();
});

it('checks a key, reports each kind of data and keeps the key out of the page', async () => {
  const github = use((url, init) => {
    const keyed = Boolean((init.headers as Record<string, string>).Authorization);
    if (url.pathname === '/users/acme') return { body: rawAccount('acme', 'User') };
    if (url.pathname === '/user') return keyed ? { body: { login: 'acme' } } : { status: 401 };
    if (url.pathname === '/user/repos') return { body: [rawRepo('hidden', 0, { private: true })] };
    if (url.pathname === '/users/acme/repos') return { body: [rawRepo('web')] };
    if (url.pathname === '/search/issues') return searchReply([]);
    if (url.pathname.includes('code-scanning'))
      return { status: 404, body: { message: 'no analysis found' } };
    if (url.pathname.includes('secret-scanning'))
      return { status: 403, body: { message: 'Resource not accessible' } };
    return { body: [] };
  });
  const person = await open('#/acme/repos');
  await person.click(await screen.findByRole('button', { name: 'Add a key' }));
  await person.type(screen.getByLabelText('Key'), 'hunter2');
  await person.click(screen.getByRole('button', { name: 'Check and add' }));
  expect(screen.getByRole('alert').textContent).toMatch(/does not look like/);
  expect(github.calls.some((c) => JSON.stringify(c.init.headers).includes('hunter2'))).toBe(false);

  await person.clear(screen.getByLabelText('Key'));
  await person.type(screen.getByLabelText('Key'), KEY);
  await person.click(screen.getByRole('button', { name: 'Check and add' }));
  expect(await screen.findByText('Tested on acme/hidden:', { exact: false })).toBeDefined();
  expect(screen.getByText('Not allowed by this key or your role')).toBeDefined();
  expect(document.body.innerHTML).not.toContain(KEY);
  expect(window.localStorage.getItem('ghod:key:acme')).toBeNull();
  await waitFor(() => expect(screen.getAllByText('hidden').length).toBeGreaterThan(0));

  await person.click(screen.getByRole('button', { name: 'Forget the key' }));
  expect(window.sessionStorage.getItem('ghod:key:acme')).toBeNull();
});

it('does not store results read with a key', async () => {
  window.sessionStorage.setItem('ghod:key:acme', JSON.stringify(KEY));
  use((url) => {
    if (url.pathname === '/users/acme') return { body: rawAccount('acme', 'User') };
    if (url.pathname === '/user') return { body: { login: 'acme' } };
    if (url.pathname === '/user/repos') return { body: [rawRepo('hidden', 0, { private: true })] };
    if (url.pathname === '/search/issues') return searchReply([]);
    return { body: [] };
  });
  await open('#/acme/repos');
  await screen.findByText('hidden');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveProperty('disabled', false),
  );
  expect(Object.keys(window.sessionStorage)).toEqual(['ghod:key:acme']);
});

it('reuses recent public results instead of asking again', async () => {
  const github = use((url) => {
    if (url.pathname === '/users/acme') return { body: rawAccount() };
    if (url.pathname === '/orgs/acme/repos') return { body: [rawRepo('web')] };
    return searchReply([]);
  });
  await open('#/acme/repos');
  await screen.findByRole('link', { name: 'web' });
  await waitFor(() => expect(Object.keys(window.sessionStorage)).toContain('ghod:cache2:acme|'));
  const before = github.calls.length;
  await go('#/');
  await go('#/acme/repos');
  await screen.findByRole('link', { name: 'web' });
  expect(github.calls).toHaveLength(before);
});

it('leaves forks out of every view until they are switched on, and remembers it', async () => {
  // Saved by a version that showed forks by default, so it says nothing about what was chosen.
  window.localStorage.setItem('ghod:settings', '{"showForks":true,"theme":"dark"}');
  const person = await open(`#/${SAMPLE}`);
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.queryByText('Backport the watcher fix')).toBeNull();
  await openShow(person);
  await person.click(screen.getByRole('switch', { name: /Forks/ }));
  expect(screen.getByText('Backport the watcher fix')).toBeDefined();
  expect(loadSettings().showForks).toBe(true);
  await person.click(screen.getByRole('switch', { name: /Forks/ }));
  await go(`#/${SAMPLE}/repos`);
  expect(screen.queryByRole('link', { name: 'vite' })).toBeNull();
  expect(screen.getByText('1 hidden')).toBeDefined();
  expect(window.localStorage.getItem('ghod:settings')).toContain('"showForks":false');
  await go(`#/${SAMPLE}/issues`);
  expect(screen.getByText('no issues in forks')).toBeDefined();
  // A direct link to a fork still works.
  await go(`#/${SAMPLE}/repo/vite`);
  expect(screen.getByText('Backport the watcher fix')).toBeDefined();
});

it('hides a repository marked as a fork by hand, until it is unmarked', async () => {
  const person = await open(`#/${SAMPLE}/repo/ios-app`);
  await person.click(screen.getByRole('button', { name: 'Treat as fork' }));
  expect(screen.getByText('Fork')).toBeDefined();
  expect(window.localStorage.getItem(`ghod:forks:${SAMPLE}`)).toContain('ios-app');
  await go(`#/${SAMPLE}/repos`);
  expect(screen.getByText('2 hidden')).toBeDefined();
  expect(screen.queryByRole('link', { name: 'ios-app' })).toBeNull();
  await go(`#/${SAMPLE}/repo/ios-app`);
  await person.click(screen.getByRole('button', { name: 'Not a fork' }));
  await go(`#/${SAMPLE}/repos`);
  expect(screen.getByRole('link', { name: 'ios-app' })).toBeDefined();
  // GitHub's own forks have nothing to choose.
  await go(`#/${SAMPLE}/repo/vite`);
  expect(screen.queryByRole('button', { name: /fork/i })).toBeNull();
});

it('looks up unloaded forks only once they are hidden', async () => {
  const github = use((url) => {
    if (url.pathname === '/users/acme') return { body: rawAccount() };
    if (url.pathname === '/orgs/acme/repos')
      return { body: [rawRepo('web')], headers: { link: '<x>; rel="next"' } };
    if (url.searchParams.get('q')?.includes('topic:'))
      return { body: { total_count: 0, items: [] } };
    if (url.pathname === '/search/repositories')
      return { body: { total_count: 1, items: [{ full_name: 'acme/old-fork' }] } };
    return searchReply([]);
  });
  const forkSearches = () =>
    github.calls.filter((call) => call.url.searchParams.get('q')?.includes('fork:only'));
  showForks();
  const person = await open('#/acme/repos');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveProperty('disabled', false),
  );
  expect(forkSearches()).toHaveLength(0);
  await person.click(screen.getByRole('switch', { name: /Forks/ }));
  expect(await screen.findByText('1 hidden')).toBeDefined();
  expect(forkSearches()).toHaveLength(1);
});

it('hides a pushed copy and its work without being told', async () => {
  const description = 'A tool that does things';
  const upstream = {
    ...rawRepo('tool', 0, { description, stargazers_count: 900 }),
    full_name: 'upstream/tool',
    created_at: '2017-01-01T00:00:00Z',
  };
  const github = use((url) => {
    if (url.pathname === '/users/acme') return { body: rawAccount() };
    if (url.pathname === '/user') return { body: { login: 'mira' } };
    if (url.pathname === '/orgs/acme/repos')
      return {
        body: [
          rawRepo('tool', 1, { description }),
          rawRepo('secret-plan', 0, { description, private: true }),
        ],
      };
    if (url.pathname === '/search/repositories')
      return { body: { total_count: 1, items: [upstream] } };
    const isPulls = url.searchParams.get('q')?.includes('is:pr');
    if (url.pathname === '/search/issues' && isPulls)
      return searchReply([
        rawItem(1, {
          title: 'Copied change',
          repository_url: 'https://api.github.com/repos/acme/tool',
        }),
      ]);
    return searchReply([]);
  });
  window.localStorage.setItem('ghod:key:acme', JSON.stringify(KEY));
  const searches = () =>
    github.calls.filter((call) => call.url.pathname === '/search/repositories');
  const ready = () =>
    waitFor(() =>
      expect(screen.getByRole('button', { name: 'Refresh' })).toHaveProperty('disabled', false),
    );
  showForks();
  const person = await open('#/acme/pulls');
  await ready();
  expect(screen.getAllByText('Copied change').length).toBeGreaterThan(0);
  expect(searches()).toHaveLength(0);
  await openShow(person);

  await person.click(screen.getByRole('switch', { name: /Forks/ }));
  expect(await screen.findByText('1 hidden')).toBeDefined();
  expect(screen.queryByText('Copied change')).toBeNull();
  expect(screen.getByText(/The only open pull request is in a fork/)).toBeDefined();
  // Names of private repositories stay private, on the wire and in storage.
  expect(searches().map((call) => call.url.searchParams.get('q'))).toEqual(['"tool" in:name']);
  expect(window.localStorage.getItem('ghod:copies:acme')).toBe('{"acme/tool":"upstream/tool"}');

  await person.click(screen.getByRole('button', { name: 'Refresh' }));
  await ready();
  expect(await screen.findByText('1 hidden')).toBeDefined();
  expect(searches()).toHaveLength(1);

  // A wrong guess can be corrected.
  await go('#/acme/repo/tool');
  expect(screen.getByRole('link', { name: 'upstream/tool' })).toBeDefined();
  await person.click(screen.getByRole('button', { name: 'Not a fork' }));
  expect(screen.queryByRole('link', { name: 'upstream/tool' })).toBeNull();
  await go('#/acme/pulls');
  expect(screen.getAllByText('Copied change').length).toBeGreaterThan(0);
});

it('says when an empty list is empty because forks are hidden', async () => {
  const names = ['checkout-web', 'payments-api', 'design-tokens', 'ios-app', 'data-pipeline'];
  const marks = [...names, 'infra', 'docs', 'email-templates', 'legacy-admin'].map((name) => [
    `sample-org/${name}`,
    true,
  ]);
  window.localStorage.setItem(`ghod:forks:${SAMPLE}`, JSON.stringify(Object.fromEntries(marks)));
  window.localStorage.setItem('ghod:settings', '{"showForks":false}');
  await open(`#/${SAMPLE}/pulls`);
  expect(screen.getByText(/^All 14 open pull requests are in forks\. Turn/)).toBeDefined();
  await go(`#/${SAMPLE}/issues`);
  expect(screen.getByText(/^All 7 open issues are in forks\. Turn/)).toBeDefined();
  await go(`#/${SAMPLE}/findings`);
  expect(screen.getByText(/^All \d+ findings ghod could read are in forks\. Turn/)).toBeDefined();
  await go(`#/${SAMPLE}/todos`);
  expect(screen.getByText(/^All \d+ todos are in forks\. Turn/)).toBeDefined();
});

const leftOutAccount = (repos: object[], more = false) =>
  use((url) => {
    const q = url.searchParams.get('q') ?? '';
    if (url.pathname === '/users/acme') return { body: rawAccount() };
    if (url.pathname === '/user') return { body: { login: 'mira' } };
    if (url.pathname === '/orgs/acme/repos')
      return { body: repos, headers: more ? { link: '<x>; rel="next"' } : undefined };
    if (q.includes('topic:noghod'))
      return { body: { total_count: 1, items: [rawRepo('quiet', 1, { topics: ['noghod'] })] } };
    if (url.pathname === '/search/repositories') return { body: { total_count: 0, items: [] } };
    if (url.pathname !== '/search/issues') return { body: [] };
    const at = (name: string) => ({ repository_url: `https://api.github.com/repos/acme/${name}` });
    const extra = q.includes('is:issue') ? { pull_request: undefined } : {};
    return searchReply([
      rawItem(1, { title: 'Kept work', ...at('web'), ...extra }),
      rawItem(2, { title: 'Hidden work', ...at('hidden'), ...extra }),
      ...(more ? [rawItem(3, { title: 'Quiet work', ...at('quiet'), ...extra })] : []),
    ]);
  });
const loaded = () =>
  waitFor(() =>
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveProperty('disabled', false),
  );
const topicSearches = (github: ReturnType<typeof use>) =>
  github.calls.filter((call) => call.url.searchParams.get('q')?.includes('topic:'));
const hiddenRepo = (extra: object = {}) =>
  rawRepo('hidden', 1, {
    topics: ['cli', 'noghod'],
    description: 'A tool that does things',
    ...extra,
  });

it('leaves a repository with the noghod topic out of everything', async () => {
  window.localStorage.setItem('ghod:key:acme', JSON.stringify(KEY));
  const github = leftOutAccount([rawRepo('web', 1), hiddenRepo({ fork: true })]);
  showForks();
  const person = await open('#/acme/pulls');
  await loaded();
  const tabs = () => screen.getByRole('navigation', { name: 'Views' }).textContent;
  // One todo for the review and one that counts the quiet pull requests.
  const expected = 'Pull requests1Repositories1Issues1Findings0Todos2';
  for (const forks of ['shown', 'hidden']) {
    for (const view of ['pulls', 'repos', 'issues', 'findings', 'todos']) {
      await go(`#/acme/${view}`);
      expect(screen.queryByText('Hidden work')).toBeNull();
      expect(screen.queryByRole('link', { name: 'hidden' })).toBeNull();
      expect(tabs()).toBe(expected);
    }
    expect(screen.getByText('1 pull request has had no activity for 30 days')).toBeDefined();
    await go('#/acme/repos');
    expect(screen.getByText(/^1 repository left out by its noghod topic\./)).toBeDefined();
    // It is a fork too, but the switch has nothing to do with it.
    expect(screen.queryByText(`1 ${forks}`)).toBeNull();
    await person.click(screen.getByRole('switch', { name: /Forks/ }));
  }
  expect(github.paths().filter((path) => path.startsWith('/repos/acme/hidden'))).toEqual([]);
  expect(github.paths()).not.toContain('/search/repositories');

  await go('#/acme/repo/hidden');
  expect(screen.getByText('This repository is left out')).toBeDefined();
  expect(screen.queryByText('Hidden work')).toBeNull();
});

it('finds repositories to leave out that are not loaded, with one search', async () => {
  const github = leftOutAccount([rawRepo('web', 1), hiddenRepo()], true);
  await open('#/acme/pulls');
  await loaded();
  expect(screen.getAllByText('Kept work').length).toBeGreaterThan(0);
  expect(screen.queryByText('Quiet work')).toBeNull();
  expect(topicSearches(github).map((call) => call.url.searchParams.get('q'))).toEqual([
    'user:acme topic:noghod fork:true',
  ]);
  await go('#/acme/repos');
  expect(screen.getByText(/^2 repositories left out by their noghod topic\./)).toBeDefined();
});

it('says so when every repository is left out', async () => {
  const github = leftOutAccount([hiddenRepo()]);
  await open('#/acme/repos');
  await loaded();
  expect(screen.getByText('Every repository is left out')).toBeDefined();
  expect(screen.queryByText(/no public repositories|is a fork/)).toBeNull();
  expect(topicSearches(github)).toHaveLength(0);
});

it('shows left out repositories, marked, once Settings says so', async () => {
  window.localStorage.setItem('ghod:key:acme', JSON.stringify(KEY));
  const github = leftOutAccount([rawRepo('web', 1), hiddenRepo()], true);
  const person = await open('#/acme/repos');
  await loaded();
  const hiddenPaths = () =>
    github.paths().filter((path) => path.startsWith('/repos/acme/hidden/') && /alerts/.test(path));
  expect(hiddenPaths()).toEqual([]);
  await person.click(screen.getByRole('button', { name: 'Settings' }));
  await person.click(screen.getByRole('switch', { name: 'Show noghod repositories' }));
  await person.click(screen.getByRole('button', { name: 'Close' }));
  const row = (name: string) => screen.getByRole('link', { name }).closest('li') as HTMLElement;
  // One is loaded, and the other came with the search for the topic.
  for (const name of ['hidden', 'quiet']) {
    expect(within(row(name)).getByTitle('Has the noghod topic').textContent).toBe('*');
    await waitFor(() => expect(within(row(name)).queryByText('Loading')).toBeNull());
  }
  expect(within(row('web')).queryByText('*')).toBeNull();
  expect(hiddenPaths()).toHaveLength(3);
  expect(topicSearches(github)).toHaveLength(1);
  await go('#/acme/pulls');
  expect(screen.getAllByText('Hidden work').length).toBeGreaterThan(0);
  expect(loadSettings().showLeftOut).toBe(true);
});

const runsAccount = () =>
  use((url) => {
    if (url.pathname === '/users/acme') return { body: rawAccount() };
    if (url.pathname === '/user') return { body: { login: 'mira' } };
    if (url.pathname === '/orgs/acme/repos')
      return {
        body: [
          rawRepo('fork', 0, { id: 100, fork: true }),
          rawRepo('old', 0, { id: 101, archived: true }),
          ...Array.from({ length: 30 }, (_, index) => rawRepo(`r${index}`, 0, { id: index })),
        ],
      };
    if (url.pathname === '/repos/acme/r0/actions/runs')
      return { body: { total_count: 1, workflow_runs: [{}] } };
    if (url.pathname === '/repos/acme/r1/actions/runs')
      return { status: 403, body: { message: 'Resource not accessible' } };
    // Seen from GitHub: a run counted but not listed, with nothing running.
    if (url.pathname === '/repos/acme/r2/actions/runs')
      return { body: { total_count: 1, workflow_runs: [] } };
    if (url.pathname.endsWith('/actions/runs'))
      return { body: { total_count: 0, workflow_runs: [] } };
    if (url.pathname === '/search/issues') return searchReply([]);
    return { body: [] };
  });
const runRequests = (github: ReturnType<typeof use>) =>
  github.paths().filter((path) => path.endsWith('/actions/runs'));

it('links a running workflow to Actions, with few requests and none on return', async () => {
  const github = runsAccount();
  await open('#/acme/repos');
  const link = await screen.findByRole('link', { name: /^r0: Workflow running/ });
  expect(link.getAttribute('href')).toBe('https://github.com/acme/r0/actions');
  await loaded();
  expect(screen.getAllByRole('link', { name: /Workflow running/ })).toHaveLength(1);
  expect(runRequests(github)).toEqual(
    ['r0', 'r1', 'r2', 'r3', 'r4'].map((name) => `/repos/acme/${name}/actions/runs`),
  );
  await waitFor(() =>
    expect(Object.keys(window.sessionStorage)).toContain('ghod:cache2:runs:acme'),
  );
  await go('#/');
  await go('#/acme/pulls');
  expect(await screen.findByRole('link', { name: /^r0: Workflow running/ })).toBeDefined();
  expect(runRequests(github)).toHaveLength(5);
});

it('checks more repositories for running workflows with a key, and again on refresh', async () => {
  window.localStorage.setItem('ghod:key:acme', JSON.stringify(KEY));
  const github = runsAccount();
  const person = await open('#/acme/repos');
  await loaded();
  await waitFor(() => expect(runRequests(github)).toHaveLength(20));
  await person.click(screen.getByRole('button', { name: 'Refresh' }));
  await loaded();
  await waitFor(() => expect(runRequests(github)).toHaveLength(40));
  expect(await screen.findByRole('link', { name: /^r0: Workflow running/ })).toBeDefined();
  expect(window.sessionStorage).toHaveLength(0);
});

it('shows the health of each repository, with the reasons on its page', async () => {
  const person = await open(`#/${SAMPLE}/repos`);
  const row = screen.getByRole('link', { name: 'payments-api' }).closest('li') as HTMLElement;
  expect(within(row).getByText('SOS').title).toContain('Oldest branch: 131 days, over 120 days');
  expect(screen.getByText(/Not everything is checked in 1 repository/)).toBeDefined();
  await person.selectOptions(screen.getByLabelText('Sort by'), 'health');
  const first = document.querySelector('.repo-list li') as HTMLElement;
  expect(within(first).getByRole('link', { name: 'payments-api' })).toBeDefined();
  await go(`#/${SAMPLE}/repo/design-tokens`);
  expect(screen.getByText('Healthy: every check passed.')).toBeDefined();
});

it('says what the healthcheck leaves out without a key, and sends nothing for it', async () => {
  const github = acme();
  await open('#/acme/repos');
  expect(await screen.findByText(/Branches are not checked/)).toBeDefined();
  await go('#/acme/repo/web');
  expect(
    await screen.findByText('No problem found, but not everything was checked.'),
  ).toBeDefined();
  expect(screen.getAllByText('Not checked, needs a key')).toHaveLength(2);
  expect(github.paths()).not.toContain('/graphql');
});

it('leaves reading code for the person to allow', async () => {
  acme();
  const person = await open('#/acme/repos');
  await person.click(await screen.findByRole('button', { name: 'Add a key' }));
  const link = () => screen.getByRole('link', { name: 'Create API key on GitHub' });
  expect(link().getAttribute('href')).not.toContain('contents=');
  await person.click(screen.getByLabelText('Contents (optional)'));
  expect(link().getAttribute('href')).toContain('contents=read');
});
