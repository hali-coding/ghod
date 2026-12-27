import type { Repo } from '../github/types';

/** GitHub answers for one repository per request, so only the latest pushed to are asked about. */
export const MAX_WITH_KEY = 20;
/** Without a key there are 60 requests an hour for the whole network. */
export const MAX_WITHOUT_KEY = 5;

/** Full name to the time a running workflow was seen, or null when there was none. */
export type Running = Record<string, number | null>;

/** The repositories most likely to have a workflow running. */
export const runCandidates = (repos: Repo[], hasKey: boolean): string[] =>
  repos
    .filter((repo) => !repo.isArchived && repo.pushedAt)
    .sort((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''))
    .slice(0, hasKey ? MAX_WITH_KEY : MAX_WITHOUT_KEY)
    .map((repo) => repo.fullName);
