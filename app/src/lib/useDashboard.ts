import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getForks, getHeadCommit, isLeftOut, isRunning, searchByName } from '../github/api';
import { type Client, createClient, isAbort, type Limits, RateLimitError } from '../github/client';
import { pool } from '../github/findings';
import type { Repo } from '../github/types';
import { type Copies, canBeCopy, readOriginals, searchGroups } from './copies';
import { includeLeftOut } from './forks';
import {
  type Dashboard,
  EMPTY,
  loadAccount,
  loadDetails,
  loadMoreRepos,
  toProblem,
  type Update,
} from './load';
import { SAMPLE } from './route';
import { type Running, runCandidates } from './running';
import { sampleDashboard, sampleRunning } from './sample';
import { loadCache, loadCopies, saveCache, saveCopies } from './storage';
import type { Choices } from './todos';

const FRESH = 5 * 60_000;

/** Reads one account, keeps public results for a few minutes, and exposes refresh and more. */
export function useDashboard(
  account: string | null,
  key: string | null,
  username: string,
  withLeftOut: boolean,
) {
  const [data, setData] = useState<Dashboard>(EMPTY);
  const [limits, setLimits] = useState<Limits>({});
  const [waitingUntil, setWaitingUntil] = useState<number | null>(null);
  const [readAt, setReadAt] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [turn, setTurn] = useState(0);
  const client = useRef<Client | null>(null);
  const update = useRef<Update>(() => undefined);
  const latest = useRef(data);
  latest.current = data;
  const force = useRef(false);
  const leftOutToo = useRef(withLeftOut);
  leftOutToo.current = withLeftOut;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` restarts the load on refresh.
  useEffect(() => {
    setLimits({});
    setWaitingUntil(null);
    if (!account) {
      setData(EMPTY);
      return;
    }
    if (account === SAMPLE) {
      setData(sampleDashboard());
      setReadAt(Date.now());
      return;
    }
    const cacheName = `${account}|${username}`;
    const cached = key ? null : loadCache<Dashboard>(cacheName);
    const refresh = force.current;
    force.current = false;

    const abort = new AbortController();
    let live = true;
    const current = createClient({
      token: key,
      signal: abort.signal,
      onLimits: (next) => live && setLimits(next),
      onWait: (until) => live && setWaitingUntil(until),
    });
    client.current = current;
    update.current = (change) => {
      if (live) setData(change);
    };
    if (cached && !refresh && Date.now() - cached.at < FRESH) {
      // A result saved by an older version can lack a newer part.
      setData({ ...EMPTY, ...cached.value });
      setReadAt(cached.at);
    } else {
      let result = EMPTY;
      const at = Date.now();
      setData(EMPTY);
      setReadAt(at);
      const report: Update = (change) => {
        result = change(result);
        if (live) setData(result);
      };
      loadAccount(current, account, username || null, report, at, leftOutToo.current).then(() => {
        if (!live) return;
        if (!result.problem) {
          if (!key) saveCache(cacheName, result, at);
        } else if (result.problem.kind === 'limit' || result.problem.kind === 'offline') {
          // Older results beat an empty page, as long as the page says how old they are.
          if (cached) {
            setData({ ...EMPTY, ...cached.value, problem: result.problem });
            setReadAt(cached.at);
          }
        }
      });
    }
    return () => {
      live = false;
      abort.abort();
    };
  }, [account, key, username, turn]);

  const refresh = useCallback(() => {
    force.current = true;
    setTurn((value) => value + 1);
  }, []);

  const loadMore = useCallback(async () => {
    const current = client.current;
    if (!current) return;
    const apply = update.current;
    setLoadingMore(true);
    try {
      await loadMoreRepos(current, latest.current, apply, leftOutToo.current);
    } catch (error) {
      if (!isAbort(error)) apply((value) => ({ ...value, problem: toProblem(error) }));
    } finally {
      setLoadingMore(false);
    }
  }, []);

  // Their findings are not read while they are left out. Showing them asks for what is missing.
  useEffect(() => {
    const current = client.current;
    if (!withLeftOut || !data.done || data.problem || !data.account || !current) return;
    const unread = includeLeftOut(data).repos.filter(
      (repo) => isLeftOut(repo) && !data.findings[repo.fullName],
    );
    if (unread.length === 0) return;
    const apply = update.current;
    loadDetails(current, data.account, unread, apply).catch((error) => {
      if (!isAbort(error)) apply((value) => ({ ...value, problem: toProblem(error) }));
    });
  }, [withLeftOut, data]);

  return {
    data,
    limits,
    waitingUntil,
    readAt,
    loadingMore,
    refresh,
    loadMore,
    client: client.current,
  };
}

/**
 * Forks outside the loaded repositories, whose pull requests and issues would otherwise slip
 * through. Null until asked. Costs one search, spent only while forks are hidden and repositories
 * remain unloaded.
 */
export function useOtherForks(client: Client | null, login: string | null, needed: boolean) {
  const [forks, setForks] = useState<{ login: string; names: string[] } | null>(null);
  const known = forks !== null && forks.login === login;
  useEffect(() => {
    if (!needed || known || !client || !login) return;
    let live = true;
    getForks(client, login)
      .then((names) => live && setForks({ login, names }))
      // Loaded forks are still hidden without this.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, login, needed, known]);
  return known ? forks.names : null;
}

/**
 * Pushed copies of other people's projects among the loaded repositories. Costs one search for up to
 * six repositories, spent only while forks are hidden, and each repository is looked up once.
 */
export function useCopies(client: Client | null, account: string, repos: Repo[], needed: boolean) {
  const [copies, setCopies] = useState<Copies>(() => loadCopies(account));
  const latest = useRef(copies);
  latest.current = copies;
  const candidates = useMemo(() => repos.filter(canBeCopy), [repos]);
  useEffect(() => {
    if (!needed || !client) return;
    let live = true;
    (async () => {
      const unread = candidates.filter((repo) => !(repo.fullName in latest.current));
      for (const group of searchGroups(unread)) {
        const { repos: found, partial } = await searchByName(
          client,
          group.map((repo) => repo.name),
        );
        if (!live) return;
        const next = { ...latest.current, ...readOriginals(group, found, partial) };
        latest.current = next;
        setCopies(next);
        saveCopies(account, next);
      }
      // What was found so far still counts, and the rest is tried again next time.
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, account, candidates, needed]);
  const complete = !client || candidates.every((repo) => repo.fullName in copies);
  return { copies, complete };
}

/**
 * Which of the latest pushed to repositories had a workflow running. Costs one request for each,
 * asked once per load: nothing polls, and results without a key are kept as long as the rest.
 */
export function useRunning(
  client: Client | null,
  account: string,
  repos: Repo[],
  readAt: number | null,
) {
  const [state, setState] = useState<{ client: Client | null; found: Running }>(() => ({
    client: null,
    found: account === SAMPLE ? sampleRunning() : {},
  }));
  const asked = useRef<{ client: Client; names: Set<string> } | null>(null);
  const cacheName = `runs:${account}`;
  const names = useMemo(
    () => (client ? runCandidates(repos, client.hasToken).join('\n') : ''),
    [client, repos],
  );
  useEffect(() => {
    if (!client || !names) return;
    // Each load has its own client.
    if (asked.current?.client !== client) {
      const cached = client.hasToken ? null : loadCache<Running>(cacheName);
      const found = cached && cached.at === readAt ? cached.value : {};
      asked.current = { client, names: new Set(Object.keys(found)) };
      setState({ client, found });
    }
    const { names: known } = asked.current;
    const unread = names.split('\n').filter((name) => !known.has(name));
    for (const name of unread) known.add(name);
    pool(unread, 6, async (name) => {
      const running = await isRunning(client, name).catch((error) => {
        if (error instanceof RateLimitError || isAbort(error)) throw error;
        // Switched off, or not allowed by the key. Either way there is nothing to show.
        return false;
      });
      setState((current) =>
        current.client === client
          ? { client, found: { ...current.found, [name]: running ? Date.now() : null } }
          : current,
      );
    }).catch(() => undefined);
  }, [client, names, cacheName, readAt]);
  useEffect(() => {
    if (state.client && !state.client.hasToken && state.client === client && readAt)
      saveCache(cacheName, state.found, readAt);
  }, [state, client, cacheName, readAt]);
  return state.client === client ? state.found : NONE_RUNNING;
}
const NONE_RUNNING: Running = {};

/** With a key, checks whether ignored pull requests have new commits. */
export function useIgnoredCommits(client: Client | null, choices: Choices, enabled: boolean) {
  const [commits, setCommits] = useState<Record<string, string>>({});
  const watched = Object.entries(choices)
    .filter(([id, choice]) => id.startsWith('pr:') && choice.ignored?.commit)
    .map(([id]) => id)
    .join('\n');
  useEffect(() => {
    if (!enabled || !client?.hasToken || !watched) return;
    let live = true;
    (async () => {
      for (const id of watched.split('\n')) {
        const [repo = '', number = ''] = id.slice(3).split('#');
        const sha = await getHeadCommit(client, repo, Number(number)).catch(() => null);
        if (!live) return;
        if (sha) setCommits((known) => ({ ...known, [id]: sha }));
      }
    })();
    return () => {
      live = false;
    };
  }, [client, watched, enabled]);
  return commits;
}
