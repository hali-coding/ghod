import { type Client, GitHubError, isAbort, RateLimitError } from './client';
import type { BranchFacts, HealthFacts, OpenFacts, Unread } from './types';

/** Three lists per repository, so 25 repositories stay under GitHub's 100 lists for one point. */
export const HEALTH_BATCH = 25;
/** Up to 500 branches of one repository. */
const BRANCH_PAGES = 5;

interface RawOpen {
  totalCount: number;
  nodes: { createdAt: string }[];
}
interface RawRefs {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: { name: string; target: { committedDate?: string } | null }[];
}
interface RawHealth {
  defaultBranchRef: { name: string } | null;
  pulls: RawOpen | null;
  issues: RawOpen | null;
  refs: RawRefs | null;
}

const OLDEST = 'states: OPEN, first: 1, orderBy: { field: CREATED_AT, direction: ASC }';
const REFS = `pageInfo { hasNextPage endCursor }
  nodes { name target { ... on Commit { committedDate } } }`;

const target = (fullName: string) => {
  const [owner = '', name = ''] = fullName.split('/');
  // GraphQL quotes strings the way JSON does.
  return `owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}`;
};

const healthQuery = (names: string[]) => `query {
${names.map((name, index) => `r${index}: repository(${target(name)}) { ...health }`).join('\n')}
}
fragment health on Repository {
  defaultBranchRef { name }
  pulls: pullRequests(${OLDEST}) { totalCount nodes { createdAt } }
  issues(${OLDEST}) { totalCount nodes { createdAt } }
  refs(refPrefix: "refs/heads/", first: 100) { ${REFS} }
}`;

const branchQuery = (name: string, after: string) => `query {
r0: repository(${target(name)}) {
  refs(refPrefix: "refs/heads/", first: 100, after: ${JSON.stringify(after)}) { ${REFS} }
}
}`;

const unread = (why: Unread): HealthFacts => ({ pulls: why, issues: why, branches: why });

/** These end the whole reading. Anything else costs only the repositories asked about. */
const mustStop = (error: unknown) => isAbort(error) || error instanceof RateLimitError;

const toOpen = (raw: RawOpen | null, why: Unread): OpenFacts | Unread =>
  raw ? { count: raw.totalCount, oldest: raw.nodes[0]?.createdAt ?? null } : why;

async function readBranches(client: Client, name: string, raw: RawHealth): Promise<BranchFacts> {
  const dates: string[] = [];
  const add = (refs: RawRefs) => {
    for (const { name: branch, target: commit } of refs.nodes) {
      if (branch !== raw.defaultBranchRef?.name && commit?.committedDate)
        dates.push(commit.committedDate);
    }
  };
  let refs = raw.refs;
  if (refs) add(refs);
  for (let page = 2; refs?.pageInfo.hasNextPage && page <= BRANCH_PAGES; page++) {
    const { data } = await client.graphql<Record<string, RawHealth | null>>(
      branchQuery(name, refs.pageInfo.endCursor ?? ''),
    );
    const next = data.r0?.refs;
    // What was read so far still counts, as an incomplete list.
    if (!next) break;
    add(next);
    refs = next;
  }
  return { dates, complete: !refs?.pageInfo.hasNextPage };
}

async function readBatch(
  client: Client,
  names: string[],
  report: (facts: Record<string, HealthFacts>) => void,
): Promise<void> {
  try {
    const { data, errors } = await client.graphql<Record<string, RawHealth | null>>(
      healthQuery(names),
    );
    for (const [index, name] of names.entries()) {
      const raw = data[`r${index}`];
      // An error names the part it belongs to, or the whole repository.
      const why = (part?: string): Unread =>
        errors.some(
          ({ type, path }) =>
            type === 'FORBIDDEN' &&
            path?.[0] === `r${index}` &&
            (path.length === 1 || path[1] === part),
        )
          ? 'no-access'
          : 'failed';
      if (!raw) {
        report({ [name]: unread(why()) });
        continue;
      }
      // Even the default branch missing means that they were not readable, not that there are none.
      const branches = raw.refs?.nodes.length
        ? await readBranches(client, name, raw).catch((error) => {
            if (mustStop(error)) throw error;
            return 'failed' as const;
          })
        : why('refs');
      report({
        [name]: {
          pulls: toOpen(raw.pulls, why('pulls')),
          issues: toOpen(raw.issues, why('issues')),
          branches,
        },
      });
    }
  } catch (error) {
    if (mustStop(error)) throw error;
    // GitHub gives up on a query after 10 seconds. Half as many repositories may still fit.
    if (error instanceof GitHubError && error.status >= 500 && names.length > 1) {
      const half = Math.ceil(names.length / 2);
      await readBatch(client, names.slice(0, half), report);
      await readBatch(client, names.slice(half), report);
      return;
    }
    report(Object.fromEntries(names.map((name) => [name, unread('failed')])));
  }
}

/** Reads what the healthcheck needs, 25 repositories per request. Needs a key. */
export async function getHealth(
  client: Client,
  names: string[],
  report: (facts: Record<string, HealthFacts>) => void,
): Promise<void> {
  for (let start = 0; start < names.length; start += HEALTH_BATCH) {
    await readBatch(client, names.slice(start, start + HEALTH_BATCH), report);
  }
}
