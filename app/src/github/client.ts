export const API = 'https://api.github.com';

export interface Limit {
  limit: number;
  remaining: number;
  /** Milliseconds since the epoch. */
  resetAt: number;
}

export type Bucket = 'core' | 'search' | 'graphql';
export type Limits = Partial<Record<Bucket, Limit>>;

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export class RateLimitError extends GitHubError {
  constructor(
    status: number,
    readonly resetAt: number,
  ) {
    super(status, 'GitHub request limit reached');
    this.name = 'RateLimitError';
  }
}

export const isAbort = (error: unknown) => (error as Error | null)?.name === 'AbortError';

/** GraphQL answers what it can and lists the rest here. */
export interface QueryError {
  type?: string;
  message: string;
  path?: (string | number)[];
}

export interface Response2<T> {
  data: T;
  hasNext: boolean;
}

export interface ClientOptions {
  token?: string | null;
  signal?: AbortSignal;
  onLimits?: (limits: Limits) => void;
  /** Called with a time when a search has to wait, and null when it carries on. */
  onWait?: (until: number | null) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Longest wait for the per-minute search limit before giving up. */
const MAX_SEARCH_WAIT = 65_000;

export type Client = ReturnType<typeof createClient>;

export function createClient(options: ClientOptions = {}) {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const limits: Limits = {};
  let searchQueue: Promise<unknown> = Promise.resolve();

  async function send<T>(path: string, bucket: Bucket, body?: object): Promise<Response2<T>> {
    options.signal?.throwIfAborted();
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(API + path, {
      headers,
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
      signal: options.signal,
      cache: 'no-store',
    });

    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    if (remaining !== null && reset !== null) {
      limits[bucket] = {
        limit: Number(response.headers.get('x-ratelimit-limit') ?? 0),
        remaining: Number(remaining),
        resetAt: Number(reset) * 1000,
      };
      options.onLimits?.({ ...limits });
    }

    if (response.ok) {
      return {
        data: (await response.json()) as T,
        hasNext: /rel="next"/.test(response.headers.get('link') ?? ''),
      };
    }

    const message = await response
      .json()
      .then((body: { message?: string }) => body.message ?? '')
      .catch(() => '');
    const limited =
      response.status === 429 ||
      (response.status === 403 && (remaining === '0' || /rate limit/i.test(message)));
    if (limited) {
      const retryAfter = Number(response.headers.get('retry-after') ?? 0) * 1000;
      const resetAt =
        remaining === '0' && reset ? Number(reset) * 1000 : now() + (retryAfter || 60_000);
      throw new RateLimitError(response.status, resetAt);
    }
    throw new GitHubError(response.status, message);
  }

  async function waitUntil(time: number) {
    // GitHub's clock and ours differ slightly, so leave a second of slack.
    const delay = time - now() + 1000;
    if (delay > MAX_SEARCH_WAIT) throw new RateLimitError(403, time);
    if (delay <= 0) return;
    options.onWait?.(time + 1000);
    await sleep(delay);
    options.onWait?.(null);
  }

  return {
    hasToken: Boolean(options.token),
    get: <T>(path: string) => send<T>(path, 'core'),

    /** GitHub refuses GraphQL without a key. */
    async graphql<T>(query: string): Promise<{ data: Partial<T>; errors: QueryError[] }> {
      const { data: reply } = await send<{ data?: T | null; errors?: QueryError[] }>(
        '/graphql',
        'graphql',
        { query },
      );
      const errors = reply.errors ?? [];
      // This limit is reported with status 200.
      if (errors.some((error) => /^RATE_LIMIT/.test(error.type ?? '')))
        throw new RateLimitError(200, limits.graphql?.resetAt ?? now() + 60_000);
      return { data: reply.data ?? {}, errors };
    },

    /** Searches run one at a time and wait for the per-minute limit instead of failing. */
    search<T>(path: string): Promise<Response2<T>> {
      const run = async () => {
        const known = limits.search;
        if (known && known.remaining <= 0) await waitUntil(known.resetAt);
        try {
          return await send<T>(path, 'search');
        } catch (error) {
          if (!(error instanceof RateLimitError)) throw error;
          await waitUntil(error.resetAt);
          return send<T>(path, 'search');
        }
      };
      const result = searchQueue.then(run, run);
      searchQueue = result.catch(() => undefined);
      return result;
    },
  };
}
