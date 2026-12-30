import type { Item } from '../github/types';

interface PullTypeRule {
  id: string;
  label: string;
  /** Whether these show until the person decides. */
  shown: boolean;
  matches: (item: Item) => boolean;
}

/** Kinds of pull request that can be hidden. A new entry here is all another switch needs. */
export const PULL_TYPES = [
  { id: 'dependabot', label: 'Dependabot', shown: true, matches: (item) => item.isDependabot },
  {
    id: 'release',
    label: 'Release PRs',
    shown: true,
    // Any label with the word in it, such as release-please's "autorelease: pending".
    matches: (item) => item.labels.some((label) => /release/i.test(label.name)),
  },
] as const satisfies PullTypeRule[];

export type PullType = (typeof PULL_TYPES)[number]['id'];
export type ShownTypes = Record<PullType, boolean>;

export const DEFAULT_TYPES = Object.fromEntries(
  PULL_TYPES.map((type) => [type.id, type.shown]),
) as ShownTypes;

/** Leaves out pull requests of any hidden type. Issues always stay. */
export function visiblePulls(items: Item[], types: ShownTypes): Item[] {
  const hidden = PULL_TYPES.filter((type) => !types[type.id]);
  if (hidden.length === 0) return items;
  return items.filter((item) => item.kind !== 'pr' || !hidden.some((type) => type.matches(item)));
}
