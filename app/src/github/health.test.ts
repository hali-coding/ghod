import { expect, it, vi } from 'vitest';
import { fakeGitHub, type Handler } from '../test/helpers';
import { createClient, RateLimitError } from './client';
import { getHealth } from './health';
import type { HealthByRepo } from './types';

const DATE = '2026-12-20T00:00:00Z';
const refs = (names: string[], endCursor: string | null = null) => ({
  pageInfo: { hasNextPage: endCursor !== null, endCursor },
  nodes: names.map((name) => ({ name, target: { committedDate: DATE } })),
});
const raw = (extra: object = {}) => ({
  defaultBranchRef: { name: 'main' },
  pulls: { totalCount: 2, nodes: [{ createdAt: DATE }] },
  issues: { totalCount: 0, nodes: [] },
  refs: refs(['main', 'fix']),
  ...extra,
});
const asked = (init: RequestInit): string => JSON.parse(String(init.body)).query;

async function read(names: string[], handler: Handler) {
  const github = fakeGitHub(handler);
  vi.stubGlobal('fetch', github.fetch);
  const found: HealthByRepo = {};
  await getHealth(createClient({ token: 'k' }), names, (facts) => Object.assign(found, facts));
  return { found, calls: github.calls };
}

it('reads 25 repositories per request and leaves out the default branch', async () => {
  const names = Array.from({ length: 50 }, (_, index) => `acme/r${index}`);
  const { found, calls } = await read(names, () => ({
    body: { data: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`r${i}`, raw()])) },
  }));
  expect(calls).toHaveLength(2);
  expect(calls[0]?.init.method).toBe('POST');
  expect(found['acme/r49']).toEqual({
    pulls: { count: 2, oldest: DATE },
    issues: { count: 0, oldest: null },
    branches: { dates: [DATE], complete: true },
  });
});

it('reads further branches, up to a point', async () => {
  const { found, calls } = await read(['acme/web'], (_, init) => ({
    body: {
      data: {
        r0: asked(init).includes('after:')
          ? { refs: refs(['more'], 'next') }
          : raw({ refs: refs(['main', 'fix'], 'next') }),
      },
    },
  }));
  expect(calls).toHaveLength(5);
  expect(found['acme/web']?.branches).toEqual({ dates: Array(5).fill(DATE), complete: false });
});

it('keeps the rest when the key may not read branches', async () => {
  const { found } = await read(['acme/web', 'acme/open'], () => ({
    body: {
      data: { r0: raw({ refs: null, defaultBranchRef: null }), r1: raw() },
      errors: [{ type: 'FORBIDDEN', path: ['r0', 'refs'], message: 'Resource not accessible' }],
    },
  }));
  expect(found['acme/web']).toMatchObject({ pulls: { count: 2 }, branches: 'no-access' });
  expect(found['acme/open']?.branches).toMatchObject({ complete: true });
});

it('does not take an empty list for having no branches', async () => {
  const { found } = await read(['acme/web'], () => ({
    body: { data: { r0: raw({ refs: refs([]), defaultBranchRef: null }) } },
  }));
  expect(found['acme/web']?.branches).toBe('failed');
});

it('asks for fewer at a time when GitHub times out', async () => {
  const { found, calls } = await read(['acme/a', 'acme/b'], (_, init) =>
    asked(init).includes('r1:') ? { status: 502 } : { body: { data: { r0: raw() } } },
  );
  expect(calls).toHaveLength(3);
  expect(found['acme/b']?.pulls).toMatchObject({ count: 2 });
});

it('says so when nothing could be read, without failing the page', async () => {
  const { found } = await read(['acme/web'], () => ({ status: 403 }));
  expect(found['acme/web']?.branches).toBe('failed');
});

it('notices the limit that GitHub reports as a success', async () => {
  const body = { errors: [{ type: 'RATE_LIMITED', message: 'limit' }] };
  vi.stubGlobal('fetch', fakeGitHub(() => ({ body })).fetch);
  await expect(createClient({ token: 'k' }).graphql('{}')).rejects.toBeInstanceOf(RateLimitError);
});

it('keeps why pull requests or issues could not be read', async () => {
  const { found } = await read(['acme/web'], () => ({
    body: {
      data: { r0: raw({ pulls: null, issues: null }) },
      errors: [{ type: 'FORBIDDEN', path: ['r0', 'pulls'], message: 'Resource not accessible' }],
    },
  }));
  expect(found['acme/web']).toMatchObject({
    pulls: 'no-access',
    issues: 'failed',
    branches: { complete: true },
  });
});

it('stops at the limit instead of asking for the next repositories', async () => {
  const github = fakeGitHub(() => ({ body: { errors: [{ type: 'RATE_LIMITED', message: '' }] } }));
  vi.stubGlobal('fetch', github.fetch);
  const names = Array.from({ length: 50 }, (_, index) => `acme/r${index}`);
  const reading = getHealth(createClient({ token: 'k' }), names, () => undefined);
  await expect(reading).rejects.toBeInstanceOf(RateLimitError);
  expect(github.calls).toHaveLength(1);
});
