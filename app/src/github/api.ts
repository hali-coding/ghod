import type { Client } from './client';
import type { Account, Item, ItemList, Repo, SignalName, Signals } from './types';

export const REPO_PAGE = 50;
const PR_PAGES = 3;
const FORK_PAGES = 3;
const DAY = 86_400_000;
export const REVIEW_DAYS = 14;
export const STALE_DAYS = 30;

/** GitHub names: letters, digits and hyphens; managed accounts also have an underscore. */
export const isAccountName = (name: string) => /^[a-z\d][a-z\d_-]{0,38}$/i.test(name);

interface RawAccount {
  login: string;
  name: string | null;
  type: string;
  avatar_url: string;
  html_url: string;
  public_repos: number;
}

interface RawRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  topics?: string[];
  language: string | null;
  stargazers_count: number;
  created_at: string;
  pushed_at: string | null;
  open_issues_count: number;
  permissions?: { push?: boolean };
}

interface RawItem {
  id: number;
  number: number;
  title: string;
  html_url: string;
  repository_url: string;
  user: { login: string; avatar_url: string } | null;
  draft?: boolean;
  created_at: string;
  updated_at: string;
  comments: number;
  labels: { name: string; color: string }[];
  pull_request?: unknown;
}

interface RawSearch {
  total_count: number;
  incomplete_results: boolean;
  items: RawItem[];
}

export async function getAccount(client: Client, name: string): Promise<Account> {
  const { data } = await client.get<RawAccount>(`/users/${encodeURIComponent(name)}`);
  return {
    login: data.login,
    name: data.name,
    kind: data.type === 'Organization' ? 'Organization' : 'User',
    avatarUrl: data.avatar_url,
    url: data.html_url,
    publicRepos: data.public_repos,
  };
}

const toRepo = (raw: RawRepo): Repo => ({
  id: raw.id,
  name: raw.name,
  fullName: raw.full_name,
  description: raw.description,
  url: raw.html_url,
  isPrivate: raw.private,
  isFork: raw.fork,
  isArchived: raw.archived,
  topics: raw.topics ?? [],
  language: raw.language,
  stars: raw.stargazers_count,
  createdAt: raw.created_at,
  pushedAt: raw.pushed_at,
  openTotal: raw.open_issues_count,
  canPush: raw.permissions?.push,
});

/** Who the key belongs to, or null without a key. */
export async function getViewer(client: Client): Promise<string | null> {
  if (!client.hasToken) return null;
  const { data } = await client.get<{ login: string }>('/user');
  return data.login;
}

export async function getRepos(
  client: Client,
  account: Account,
  viewer: string | null,
  page = 1,
): Promise<{ repos: Repo[]; hasMore: boolean }> {
  const query = `sort=pushed&direction=desc&per_page=${REPO_PAGE}&page=${page}`;
  const own = viewer?.toLowerCase() === account.login.toLowerCase();
  // Only /user/repos includes private repositories of a personal account.
  const path =
    account.kind === 'Organization'
      ? `/orgs/${account.login}/repos?${query}`
      : own
        ? `/user/repos?affiliation=owner&${query}`
        : `/users/${account.login}/repos?${query}`;
  const { data, hasNext } = await client.get<RawRepo[]>(path);
  return { repos: data.map(toRepo), hasMore: hasNext };
}

/** Reads up to 30 named repositories with one search. */
export async function getReposByName(client: Client, names: string[]): Promise<Repo[]> {
  const q = [...names.slice(0, 30).map((name) => `repo:${name}`), 'fork:true'].join(' ');
  const { data } = await client.search<{ items: RawRepo[] }>(
    `/search/repositories?q=${encodeURIComponent(q)}&per_page=30`,
  );
  return data.items.map(toRepo);
}

/** Names of every fork in the account, including repositories that are not loaded yet. */
export async function getForks(client: Client, login: string): Promise<string[]> {
  const names: string[] = [];
  for (let page = 1; page <= FORK_PAGES; page++) {
    const q = encodeURIComponent(`user:${login} fork:only`);
    const { data } = await client.search<{ total_count: number; items: RawRepo[] }>(
      `/search/repositories?q=${q}&per_page=100&page=${page}`,
    );
    names.push(...data.items.map((raw) => raw.full_name));
    if (names.length >= data.total_count || data.items.length === 0) break;
  }
  return names;
}

/** A repository with this topic on GitHub is left out of ghod. */
export const LEAVE_OUT = 'noghod';
export const isLeftOut = (repo: Repo) => repo.topics.includes(LEAVE_OUT);

/** The repositories to leave out, including those that are not loaded yet. */
export async function getLeftOut(client: Client, login: string): Promise<Repo[]> {
  const q = encodeURIComponent(`user:${login} topic:${LEAVE_OUT} fork:true`);
  const { data } = await client.search<{ items: RawRepo[] }>(
    `/search/repositories?q=${q}&per_page=100`,
  );
  return data.items.map(toRepo);
}

/** Repositories of any owner with one of these names, most starred first. */
export async function searchByName(
  client: Client,
  names: string[],
): Promise<{ repos: Repo[]; partial: boolean }> {
  const params = new URLSearchParams({
    q: nameQuery(names),
    sort: 'stars',
    order: 'desc',
    per_page: '100',
  });
  const { data } = await client.search<{ incomplete_results: boolean; items: RawRepo[] }>(
    `/search/repositories?${params}`,
  );
  return { repos: data.items.map(toRepo), partial: data.incomplete_results };
}
export const nameQuery = (names: string[]) =>
  `${names.map((name) => `"${name}"`).join(' OR ')} in:name`;

const toItem = (raw: RawItem): Item => ({
  id: raw.id,
  kind: raw.pull_request ? 'pr' : 'issue',
  number: raw.number,
  title: raw.title,
  url: raw.html_url,
  repo: raw.repository_url.split('/').slice(-2).join('/'),
  author: raw.user?.login ?? 'ghost',
  authorAvatar: raw.user?.avatar_url ?? null,
  isDependabot: raw.user?.login === 'dependabot[bot]',
  isDraft: raw.draft ?? false,
  createdAt: raw.created_at,
  updatedAt: raw.updated_at,
  comments: raw.comments,
  labels: raw.labels.map(({ name, color }) => ({ name, color })),
});

async function search(client: Client, q: string, page = 1): Promise<ItemList> {
  const params = new URLSearchParams({
    q,
    sort: 'created',
    order: 'desc',
    per_page: '100',
    page: String(page),
  });
  const { data } = await client.search<RawSearch>(`/search/issues?${params}`);
  return {
    items: data.items.map(toItem),
    total: data.total_count,
    partial: data.incomplete_results,
  };
}

export async function getPulls(client: Client, login: string): Promise<ItemList> {
  const list = await search(client, `user:${login} is:pr is:open`);
  const pages = Math.min(PR_PAGES, Math.ceil(list.total / 100));
  for (let page = 2; page <= pages; page++) {
    const next = await search(client, `user:${login} is:pr is:open`, page);
    list.items.push(...next.items);
    list.partial ||= next.partial;
  }
  // A pull request opened between two pages can appear on both.
  list.items = [...new Map(list.items.map((item) => [item.id, item])).values()];
  return list;
}

export const getIssues = (client: Client, login: string) =>
  search(client, `user:${login} is:issue is:open`);

export const getRepoItems = (client: Client, fullName: string, kind: 'pr' | 'issue') =>
  search(client, `repo:${fullName} is:${kind} is:open`);

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The searches behind the todos. With a username they cover only that person's work. */
export function signalQueries(
  login: string,
  username: string | null,
  now: number,
): Partial<Record<SignalName, string>> {
  const open = `user:${login} is:pr is:open archived:false`;
  const recent = day(now - REVIEW_DAYS * DAY);
  const old = day(now - STALE_DAYS * DAY);
  if (username) {
    const mine = `${open} author:${username}`;
    return {
      review: `${open} draft:false review-requested:${username}`,
      failing: `${mine} status:failure`,
      changes: `${mine} review:changes_requested`,
      ready: `${mine} draft:false review:approved status:success`,
      stale: `${mine} updated:<${old}`,
    };
  }
  return {
    review: `${open} draft:false review:none created:>=${recent}`,
    failing: `${open} status:failure updated:>=${recent}`,
    ready: `${open} draft:false review:approved status:success`,
    stale: `${open} updated:<${old}`,
  };
}

export async function getSignals(
  client: Client,
  login: string,
  username: string | null,
  now: number,
): Promise<Signals> {
  const signals: Signals = {};
  for (const [name, q] of Object.entries(signalQueries(login, username, now))) {
    signals[name as SignalName] = await search(client, q);
  }
  return signals;
}

/** Latest commit on a pull request, used to notice new pushes to ignored ones. */
export async function getHeadCommit(client: Client, repo: string, number: number) {
  const { data } = await client.get<{ head: { sha: string } }>(`/repos/${repo}/pulls/${number}`);
  return data.head.sha;
}

/** Whether a workflow is running right now. GitHub can only be asked one repository at a time. */
export async function isRunning(client: Client, repo: string): Promise<boolean> {
  const { data } = await client.get<{ workflow_runs: unknown[] }>(
    `/repos/${repo}/actions/runs?status=in_progress&per_page=1`,
  );
  // Not total_count: GitHub has been seen to count a run that it then does not list.
  return data.workflow_runs.length > 0;
}
