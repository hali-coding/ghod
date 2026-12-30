import { type Client, GitHubError, RateLimitError } from '../github/client';
import { refusalState } from '../github/findings';
import type { Repo } from '../github/types';

export const PERMISSIONS = [
  { id: 'pull_requests', label: 'Pull requests', path: 'pulls' },
  { id: 'issues', label: 'Issues', path: 'issues' },
  { id: 'vulnerability_alerts', label: 'Dependabot alerts', path: 'dependabot/alerts' },
  { id: 'security_events', label: 'Code scanning alerts', path: 'code-scanning/alerts' },
  {
    id: 'secret_scanning_alerts',
    label: 'Secret scanning alerts',
    path: 'secret-scanning/alerts',
  },
  { id: 'actions', label: 'Actions', path: 'actions/runs' },
  { id: 'contents', label: 'Contents (optional)', path: 'branches' },
] as const;
export type PermissionId = (typeof PERMISSIONS)[number]['id'];
/** Contents also opens the code, so it is left for the person to tick. */
export const DEFAULT_PERMISSIONS: PermissionId[] = PERMISSIONS.map((one) => one.id).filter(
  (id) => id !== 'contents',
);

/** GitHub's token page with everything it accepts from a link already filled in. */
export function createKeyUrl(account: string, permissions: PermissionId[], days: number): string {
  const params = new URLSearchParams({
    name: `ghod ${account}`.slice(0, 40),
    description: 'Read-only access for the ghod dashboard',
    target_name: account,
    expires_in: String(days),
    metadata: 'read',
  });
  for (const id of permissions) params.set(id, 'read');
  return `https://github.com/settings/personal-access-tokens/new?${params}`;
}

/** Catches a pasted password or stray text before it is sent anywhere. */
export const looksLikeKey = (text: string) =>
  /^(github_pat_\w{20,}|gh[pousr]_\w{20,}|[0-9a-f]{40})$/.test(text);

export type CheckResult = 'works' | 'public-only' | 'off' | 'refused' | 'unclear';

export interface KeyReport {
  viewer: string;
  /** Repository the checks ran against. */
  repo: string | null;
  results: { id: PermissionId; label: string; result: CheckResult }[];
}

/** Tries each kind of data once and reports what the key can really read. */
export async function checkKey(client: Client, viewer: string, repos: Repo[]): Promise<KeyReport> {
  // A private repository gives a real answer; public pull requests are readable by any key.
  const active = repos.filter((repo) => !repo.isArchived);
  const target = active.find((repo) => repo.isPrivate) ?? active[0] ?? repos[0];
  if (!target) return { viewer, repo: null, results: [] };
  const results = await Promise.all(
    PERMISSIONS.map(async ({ id, label, path }) => {
      let result: CheckResult;
      try {
        await client.get(
          `/repos/${target.fullName}/${path}?per_page=1${path.startsWith('secret') ? '&hide_secret=true' : ''}`,
        );
        const open =
          id === 'pull_requests' || id === 'issues' || id === 'actions' || id === 'contents';
        result = open && !target.isPrivate ? 'public-only' : 'works';
      } catch (error) {
        if (error instanceof RateLimitError) throw error;
        const state = refusalState(error);
        result = state === 'off' ? 'off' : state === 'no-access' ? 'refused' : 'unclear';
      }
      return { id, label, result };
    }),
  );
  return { viewer, repo: target.fullName, results };
}

export const isBadKey = (error: unknown) => error instanceof GitHubError && error.status === 401;
