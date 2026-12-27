import { nameQuery } from '../github/api';
import type { Repo } from '../github/types';

/** GitHub marks only what its Fork button made. A copy that was pushed has to be recognised. */
const MIN_STARS = 10;
const MIN_WORDS = 4;
/** GitHub allows five ORs in a search, and 256 characters. */
const NAMES_PER_SEARCH = 6;
const MAX_QUERY = 255;

/** Full name to the original's full name, or null when none was found. */
export type Copies = Record<string, string | null>;

const text = (value: string | null) => (value ?? '').trim().toLowerCase();
const ownerOf = (repo: Repo) => text(repo.fullName.split('/')[0] ?? '');

/** Private names must not leave the account, and a short description proves nothing. */
export const canBeCopy = (repo: Repo) =>
  !repo.isFork &&
  !repo.isPrivate &&
  Boolean(repo.createdAt) &&
  text(repo.description).split(/\s+/).length >= MIN_WORDS;

/** The repository this one was copied from: same name and description, older and better known. */
export function findOriginal(repo: Repo, found: Repo[]): string | null {
  if (!canBeCopy(repo)) return null;
  const originals = found.filter(
    (one) =>
      !one.isPrivate &&
      ownerOf(one) !== ownerOf(repo) &&
      text(one.name) === text(repo.name) &&
      text(one.description) === text(repo.description) &&
      one.stars >= MIN_STARS &&
      one.stars > repo.stars &&
      Date.parse(one.createdAt) < Date.parse(repo.createdAt),
  );
  return originals.sort((a, b) => b.stars - a.stars)[0]?.fullName ?? null;
}

/** The answers one search gives. A search GitHub cut short can't show that there is no original. */
export function readOriginals(group: Repo[], found: Repo[], partial: boolean): Copies {
  const answers = group.map((repo) => [repo.fullName, findOriginal(repo, found)] as const);
  return Object.fromEntries(answers.filter(([, original]) => original || !partial));
}

/** Groups repositories so that each group fits one search. Those with open work go first. */
export function searchGroups(repos: Repo[]): Repo[][] {
  const groups: Repo[][] = [];
  const sorted = repos.toSorted((a, b) => Number(b.openTotal > 0) - Number(a.openTotal > 0));
  for (const repo of sorted) {
    const last = groups.at(-1);
    const names = [...(last ?? []), repo].map((one) => one.name);
    if (last && names.length <= NAMES_PER_SEARCH && nameQuery(names).length <= MAX_QUERY) {
      last.push(repo);
    } else groups.push([repo]);
  }
  return groups;
}
