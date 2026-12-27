import type { Finding, FindingsByRepo, Item, ItemList, Repo } from '../github/types';

export const NOW = Date.parse('2026-12-27T12:00:00Z');

export const pull = (number: number, extra: Partial<Item> = {}): Item => ({
  id: number,
  kind: 'pr',
  number,
  title: `Change ${number}`,
  url: `https://github.com/acme/web/pull/${number}`,
  repo: 'acme/web',
  author: 'mira',
  authorAvatar: null,
  isDependabot: false,
  isDraft: false,
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-21T00:00:00Z',
  comments: 0,
  labels: [],
  ...extra,
});

export const list = (items: Item[], total = items.length, partial = false): ItemList => ({
  items,
  total,
  partial,
});

export const repo = (name: string, extra: Partial<Repo> = {}): Repo => ({
  id: name.length,
  name,
  fullName: `acme/${name}`,
  description: null,
  url: `https://github.com/acme/${name}`,
  isPrivate: false,
  isFork: false,
  isArchived: false,
  topics: [],
  language: null,
  stars: 0,
  createdAt: '2026-01-01T00:00:00Z',
  pushedAt: '2026-12-26T00:00:00Z',
  openTotal: 0,
  canPush: true,
  ...extra,
});

export const finding = (extra: Partial<Finding> = {}): Finding => ({
  type: 'code',
  number: 1,
  repo: 'acme/web',
  title: 'Bad redirect',
  detail: 'CodeQL',
  severity: 'high',
  url: 'https://github.com/acme/web/security/code-scanning/1',
  createdAt: '2026-12-20T00:00:00Z',
  ...extra,
});

export const findingsWith = (...found: Finding[]): FindingsByRepo => ({
  'acme/web': {
    dependabot: { state: 'ok', findings: [], more: false },
    code: { state: 'ok', findings: found, more: false },
    secret: { state: 'ok', findings: [], more: false },
  },
});

interface Reply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}
export type Handler = (url: URL, init: RequestInit) => Reply | undefined;

/** A stand-in for api.github.com that records what was asked. */
export function fakeGitHub(handler: Handler) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetch = async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    const reply = handler(url, init) ?? { status: 404, body: { message: 'Not Found' } };
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200,
      headers: reply.headers,
    });
  };
  return { fetch, calls, paths: () => calls.map((call) => call.url.pathname) };
}

export const rawAccount = (login = 'acme', type = 'Organization', repos = 2) => ({
  login,
  name: null,
  type,
  avatar_url: '',
  html_url: `https://github.com/${login}`,
  public_repos: repos,
});

export const rawRepo = (name: string, open = 0, extra: object = {}) => ({
  id: name.length,
  name,
  full_name: `acme/${name}`,
  description: null,
  html_url: `https://github.com/acme/${name}`,
  private: false,
  fork: false,
  archived: false,
  topics: [],
  language: null,
  stargazers_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  pushed_at: '2026-12-26T00:00:00Z',
  open_issues_count: open,
  ...extra,
});

export const rawItem = (number: number, extra: object = {}) => ({
  id: number,
  number,
  title: `Change ${number}`,
  html_url: `https://github.com/acme/web/pull/${number}`,
  repository_url: 'https://api.github.com/repos/acme/web',
  user: { login: 'mira', avatar_url: '' },
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-21T00:00:00Z',
  comments: 0,
  labels: [],
  pull_request: {},
  ...extra,
});

export const searchReply = (items: object[], total = items.length) => ({
  body: { total_count: total, incomplete_results: false, items },
});
