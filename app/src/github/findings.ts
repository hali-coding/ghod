import { type Client, GitHubError, RateLimitError } from './client';
import {
  type Account,
  type CellState,
  FINDING_TYPES,
  type Finding,
  type FindingCell,
  type FindingsByRepo,
  type FindingType,
  type Repo,
  type Severity,
} from './types';

const PATHS: Record<FindingType, string> = {
  dependabot: 'dependabot/alerts?state=open&per_page=100',
  code: 'code-scanning/alerts?state=open&per_page=100',
  // hide_secret keeps the literal secret out of the response altogether.
  secret: 'secret-scanning/alerts?state=open&hide_secret=true&per_page=100',
};

/** Requests in flight at once when asking repository by repository. */
const PARALLEL = 6;
/** Stop reading an organization-wide list after this many pages of 100. */
const ORG_PAGES = 5;

const cell = (state: CellState, findings: Finding[] = [], more = false): FindingCell => ({
  state,
  findings,
  more,
});

export const emptyCells = (state: CellState): Record<FindingType, FindingCell> => ({
  dependabot: cell(state),
  code: cell(state),
  secret: cell(state),
});

function toSeverity(value: unknown): Severity {
  switch (value) {
    case 'critical':
    case 'high':
    case 'medium':
    case 'low':
      return value;
    case 'moderate':
    case 'warning':
      return 'medium';
    case 'error':
      return 'high';
    case 'note':
      return 'low';
    default:
      return 'unknown';
  }
}

interface RawAlert {
  number: number;
  html_url: string;
  created_at: string;
  repository?: { full_name: string };
  security_advisory?: { summary?: string; severity?: string };
  dependency?: { package?: { name?: string; ecosystem?: string } };
  rule?: {
    name?: string;
    id?: string;
    description?: string;
    severity?: string;
    security_severity_level?: string | null;
  };
  tool?: { name?: string };
  secret_type?: string;
  secret_type_display_name?: string;
}

/**
 * Copies only the named fields. The `secret` field of a secret scanning alert is never read,
 * so it cannot reach the page even if GitHub ignored hide_secret.
 */
export function toFinding(type: FindingType, raw: RawAlert, repo: string): Finding {
  const base = {
    type,
    number: raw.number,
    repo: raw.repository?.full_name ?? repo,
    url: raw.html_url,
    createdAt: raw.created_at,
  };
  if (type === 'dependabot') {
    return {
      ...base,
      title: raw.security_advisory?.summary ?? 'Vulnerable dependency',
      detail: [raw.dependency?.package?.name, raw.dependency?.package?.ecosystem]
        .filter(Boolean)
        .join(' · '),
      severity: toSeverity(raw.security_advisory?.severity),
    };
  }
  if (type === 'code') {
    return {
      ...base,
      title: raw.rule?.description ?? raw.rule?.name ?? raw.rule?.id ?? 'Code scanning alert',
      detail: raw.tool?.name ?? '',
      severity: toSeverity(raw.rule?.security_severity_level ?? raw.rule?.severity),
    };
  }
  return {
    ...base,
    title: raw.secret_type_display_name ?? raw.secret_type ?? 'Exposed secret',
    detail: 'Value hidden',
    // GitHub gives secrets no severity. A leaked secret is treated as high.
    severity: 'high',
  };
}

/** Works out why GitHub refused, without claiming more than the reply says. */
export function refusalState(error: unknown): CellState {
  if (!(error instanceof GitHubError)) return 'error';
  if (
    /disabled|not enabled|must be enabled|no analysis found|not available for archived/i.test(
      error.message,
    )
  )
    return 'off';
  if (error.status === 401 || error.status === 403) return 'no-access';
  if (error.status === 404) return 'off-or-no-access';
  return 'error';
}

async function repoCell(client: Client, repo: string, type: FindingType): Promise<FindingCell> {
  try {
    const { data, hasNext } = await client.get<RawAlert[]>(`/repos/${repo}/${PATHS[type]}`);
    return cell(
      'ok',
      data.map((raw) => toFinding(type, raw, repo)),
      hasNext,
    );
  } catch (error) {
    if (error instanceof RateLimitError || (error as Error).name === 'AbortError') throw error;
    return cell(refusalState(error));
  }
}

/** Runs jobs a few at a time, in order. */
export async function pool<T>(jobs: T[], size: number, run: (job: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) await run(jobs[next++] as T);
  };
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
}

/**
 * Reads findings for the given repositories and reports each cell as it arrives.
 * Organizations are asked once per kind; that answers only for owners and security managers,
 * so a refusal falls back to asking each repository.
 */
export async function getFindings(
  client: Client,
  account: Account,
  repos: Repo[],
  onCells: (cells: Partial<FindingsByRepo>, type: FindingType) => void,
): Promise<void> {
  const report = (repo: string, type: FindingType, value: FindingCell) =>
    onCells({ [repo]: { [type]: value } as Record<FindingType, FindingCell> }, type);

  const orgWide = new Map<FindingType, Set<string>>();
  if (account.kind === 'Organization') {
    for (const type of FINDING_TYPES) {
      const found = await orgFindings(client, account.login, type);
      if (found) {
        orgWide.set(type, new Set(found.findings.map((finding) => finding.repo)));
        for (const repo of repos) {
          const own = found.findings.filter((finding) => finding.repo === repo.fullName);
          // An organization list says nothing about repositories without alerts: they may be
          // clean or switched off. Those are asked individually below.
          if (own.length > 0) report(repo.fullName, type, cell('ok', own, found.more));
        }
      }
    }
  }

  const jobs = repos.flatMap((repo) =>
    FINDING_TYPES.filter((type) => !orgWide.get(type)?.has(repo.fullName)).map((type) => ({
      repo,
      type,
    })),
  );
  await pool(jobs, PARALLEL, async ({ repo, type }) => {
    // Alerts need write access, so don't spend a request GitHub will refuse.
    const value =
      repo.canPush === false && account.kind === 'User'
        ? cell('no-access')
        : await repoCell(client, repo.fullName, type);
    report(repo.fullName, type, value);
  });
}

async function orgFindings(client: Client, org: string, type: FindingType) {
  const findings: Finding[] = [];
  // Dependabot pages by cursor only, so read just the first page of that one.
  const pages = type === 'dependabot' ? 1 : ORG_PAGES;
  let more = false;
  try {
    for (let page = 1; page <= pages; page++) {
      const suffix = page > 1 ? `&page=${page}` : '';
      const { data, hasNext } = await client.get<RawAlert[]>(
        `/orgs/${org}/${PATHS[type]}${suffix}`,
      );
      findings.push(...data.map((raw) => toFinding(type, raw, '')));
      more = hasNext;
      if (!hasNext) break;
    }
    return { findings, more };
  } catch (error) {
    if (error instanceof RateLimitError || (error as Error).name === 'AbortError') throw error;
    return null;
  }
}
