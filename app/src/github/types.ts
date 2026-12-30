export type AccountKind = 'User' | 'Organization';

export interface Account {
  login: string;
  name: string | null;
  kind: AccountKind;
  avatarUrl: string;
  url: string;
  publicRepos: number;
}

export interface Repo {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  isPrivate: boolean;
  isFork: boolean;
  isArchived: boolean;
  topics: string[];
  language: string | null;
  stars: number;
  createdAt: string;
  pushedAt: string | null;
  /** GitHub's total, which counts issues and pull requests together. */
  openTotal: number;
  /** False when GitHub says the viewer has no write access; undefined when it does not say. */
  canPush?: boolean;
}

export interface Item {
  id: number;
  kind: 'pr' | 'issue';
  number: number;
  title: string;
  url: string;
  /** owner/name */
  repo: string;
  author: string;
  authorAvatar: string | null;
  isDependabot: boolean;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  comments: number;
  labels: { name: string; color: string }[];
}

export interface ItemList {
  items: Item[];
  /** GitHub's total, which can be larger than items.length. */
  total: number;
  /** GitHub gave up early and the list may miss some results. */
  partial: boolean;
}

export const FINDING_TYPES = ['dependabot', 'code', 'secret'] as const;
export type FindingType = (typeof FINDING_TYPES)[number];
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export interface Finding {
  type: FindingType;
  number: number;
  repo: string;
  title: string;
  detail: string;
  severity: Severity;
  url: string;
  createdAt: string;
}

export type CellState =
  'loading' | 'ok' | 'needs-key' | 'no-access' | 'off' | 'off-or-no-access' | 'error';

/** What is known about one kind of finding in one repository. */
export interface FindingCell {
  state: CellState;
  findings: Finding[];
  /** True when GitHub has more than were read. */
  more: boolean;
}

export type FindingsByRepo = Record<string, Record<FindingType, FindingCell>>;

export type SignalName = 'review' | 'failing' | 'changes' | 'ready' | 'stale';
export type Signals = Partial<Record<SignalName, ItemList>>;

/** The open pull requests or issues of one repository. */
export interface OpenFacts {
  count: number;
  /** When the oldest was opened. Null when there are none. */
  oldest: string | null;
}

export interface BranchFacts {
  /** Last commit of every branch except the default one. */
  dates: string[];
  /** False when the repository has more branches than were read. */
  complete: boolean;
}

export type Unread = 'no-access' | 'failed';

/** What a key can read for the healthcheck, or why it could not be read. */
export interface HealthFacts {
  pulls: OpenFacts | Unread;
  issues: OpenFacts | Unread;
  branches: BranchFacts | Unread;
}
export type HealthByRepo = Record<string, HealthFacts>;
