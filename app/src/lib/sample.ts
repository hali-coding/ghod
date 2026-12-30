import type {
  CellState,
  Finding,
  FindingCell,
  FindingsByRepo,
  FindingType,
  HealthByRepo,
  Item,
  ItemList,
  Repo,
  Severity,
} from '../github/types';
import type { Dashboard } from './load';
import type { Running } from './running';

/** Invented data for trying every view, including states a real account may not have. */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const OWNER = 'sample-org';
const HOME = 'https://github.com';

const REPOS: [string, string, string | null, number, number, Partial<Repo>?][] = [
  ['checkout-web', 'Storefront and checkout flow', 'TypeScript', 0.4, 9],
  ['payments-api', 'Card and invoice payments', 'Go', 2, 6, { isPrivate: true }],
  ['design-tokens', 'Colours, type and spacing shared by every app', 'CSS', 7, 2],
  ['ios-app', 'Customer app for iPhone', 'Swift', 20, 11, { isPrivate: true }],
  ['data-pipeline', 'Nightly exports to the warehouse', 'Python', 49, 4],
  ['infra', 'Terraform for all environments', 'HCL', 75, 3, { isPrivate: true }],
  ['docs', 'Public documentation site', 'MDX', 150, 5],
  ['email-templates', 'Transactional email', 'HTML', 420, 0],
  ['vite', 'Our patched copy of Vite', 'TypeScript', 500, 0, { isFork: true }],
  ['spike-notes', 'Throwaway experiments', 'TypeScript', 30, 0, { topics: ['noghod'] }],
  ['legacy-admin', 'Replaced by checkout-web', 'Ruby', 9000, 1, { isArchived: true }],
];

type PullRow = [repo: string, title: string, author: string, hours: number, flags?: string];
const PULLS: PullRow[] = [
  ['checkout-web', 'Keep the basket when a session expires', 'mira-k', 1, 'review'],
  ['payments-api', 'Retry webhook deliveries with backoff', 'tomasz', 3, 'review failing'],
  ['checkout-web', 'Bump vite from 8.4.4 to 8.4.6', 'dependabot[bot]', 5, 'review'],
  ['ios-app', 'Support Dynamic Type on the order screen', 'annelie', 9, 'draft'],
  ['design-tokens', 'Add high contrast theme', 'joss', 22, 'ready'],
  ['design-tokens', 'chore(main): release 2.4.0', 'release-bot', 26, 'autorelease: pending'],
  ['infra', 'Rotate staging certificates automatically', 'tomasz', 30, 'changes'],
  ['payments-api', 'Bump golang.org/x/net from 0.51.0 to 0.52.0', 'dependabot[bot]', 41, 'failing'],
  ['data-pipeline', 'Skip empty partitions in the nightly export', 'priyan', 55, 'ready'],
  ['docs', 'Explain refund states', 'mira-k', 80, 'review'],
  ['checkout-web', 'Remove the old address form', 'joss', 130],
  ['vite', 'Backport the watcher fix', 'joss', 510],
  ['ios-app', 'Try the new navigation stack', 'annelie', 1100, 'stale'],
  ['docs', 'Translate the quick start to Swedish', 'lena-h', 1500, 'stale'],
];
const ISSUES: PullRow[] = [
  ['checkout-web', 'Postcode field rejects valid Irish Eircodes', 'lena-h', 2, 'bug'],
  ['ios-app', 'Order history is blank after restoring a backup', 'annelie', 12, 'bug'],
  ['payments-api', 'Document idempotency keys', 'priyan', 26, 'docs'],
  ['docs', 'Broken link on the webhooks page', 'visitor-22', 31, 'docs'],
  ['data-pipeline', 'Export takes over an hour on month end', 'priyan', 90, 'performance'],
  ['checkout-web', 'Offer Apple Pay on the basket page', 'mira-k', 200, 'idea'],
  ['infra', 'Pin the provider versions', 'tomasz', 260],
];

const LABELS: Record<string, string> = {
  bug: 'd73a4a',
  docs: '0075ca',
  performance: 'fbca04',
  idea: 'a2eeef',
  'autorelease: pending': 'ededed',
};

export const sampleRunning = (now = Date.now()): Running => ({
  [`${OWNER}/checkout-web`]: now,
  [`${OWNER}/payments-api`]: now,
});

export function sampleDashboard(now = Date.now()): Dashboard {
  const ago = (hours: number) => new Date(now - hours * HOUR).toISOString();
  const toItem =
    (kind: 'pr' | 'issue', start: number) =>
    ([repo, title, author, hours, flags = '']: PullRow, index: number): Item => ({
      id: start + index,
      kind,
      number: start + 40 - index,
      title,
      url: HOME,
      repo: `${OWNER}/${repo}`,
      author,
      authorAvatar: null,
      isDependabot: author === 'dependabot[bot]',
      isDraft: flags.includes('draft'),
      createdAt: ago(hours),
      updatedAt: ago(hours * 0.8),
      comments: (index * 7) % 5,
      labels: LABELS[flags] ? [{ name: flags, color: LABELS[flags] }] : [],
    });
  const pulls = PULLS.map(toItem('pr', 200));
  const issues = ISSUES.map(toItem('issue', 100));
  const list = (items: Item[]): ItemList => ({ items, total: items.length, partial: false });
  const flagged = (flag: string) =>
    list(pulls.filter((_, index) => PULLS[index]?.[4]?.split(' ').includes(flag)));

  const finding = (
    type: FindingType,
    repo: string,
    number: number,
    severity: Severity,
    title: string,
    detail: string,
  ): Finding => ({
    type,
    repo: `${OWNER}/${repo}`,
    number,
    severity,
    title,
    detail,
    url: HOME,
    createdAt: new Date(now - number * 0.7 * DAY).toISOString(),
  });
  const FOUND = [
    finding(
      'dependabot',
      'payments-api',
      12,
      'critical',
      'Request smuggling in HTTP parser',
      'http-parser · go',
    ),
    finding(
      'dependabot',
      'checkout-web',
      31,
      'medium',
      'Prototype pollution in query parsing',
      'qs-lite · npm',
    ),
    finding(
      'dependabot',
      'data-pipeline',
      7,
      'low',
      'Slow regular expression in date parsing',
      'dates · pip',
    ),
    finding('code', 'checkout-web', 4, 'high', 'Unvalidated redirect after sign-in', 'CodeQL'),
    finding('code', 'docs', 2, 'low', 'Unused variable in build script', 'CodeQL'),
    finding('secret', 'ios-app', 1, 'high', 'Stripe API Key', 'Value hidden'),
  ];
  const states: Record<string, Partial<Record<FindingType, CellState>>> = {
    infra: { dependabot: 'ok', code: 'off', secret: 'no-access' },
    docs: { secret: 'off-or-no-access' },
    'legacy-admin': { dependabot: 'off', code: 'off', secret: 'off' },
  };
  const findings: FindingsByRepo = {};
  for (const [name] of REPOS) {
    const cell = (type: FindingType): FindingCell => ({
      state: states[name]?.[type] ?? 'ok',
      findings: FOUND.filter((f) => f.type === type && f.repo === `${OWNER}/${name}`),
      more: false,
    });
    findings[`${OWNER}/${name}`] = {
      dependabot: cell('dependabot'),
      code: cell('code'),
      secret: cell('secret'),
    };
  }

  // Days since the last commit on each branch besides the default one.
  const branches: Record<string, number[]> = {
    'checkout-web': [0, 1, 1, 2, 3, 4, 6, 8, 11, 15, 21, 27],
    'payments-api': [0, 2, 9, 34, 131],
    'design-tokens': [1, 3],
    'data-pipeline': [2, 12],
    'ios-app': [1, 5, 46],
    docs: [3, 62],
  };
  const health: HealthByRepo = {};
  for (const [name] of REPOS) {
    const open = (rows: PullRow[]) => {
      const hours = rows.filter(([repo]) => repo === name).map((row) => row[3]);
      return { count: hours.length, oldest: hours.length ? ago(Math.max(...hours)) : null };
    };
    health[`${OWNER}/${name}`] = {
      pulls: open(PULLS),
      issues: open(ISSUES),
      branches:
        name === 'infra'
          ? 'no-access'
          : { dates: (branches[name] ?? []).map((days) => ago(days * 24)), complete: true },
    };
  }

  const count = (items: Item[], repo: string) =>
    items.filter((item) => item.repo === `${OWNER}/${repo}`).length;
  return {
    account: {
      login: OWNER,
      name: 'Sample organization',
      kind: 'Organization',
      avatarUrl: '',
      url: HOME,
      publicRepos: 7,
    },
    viewer: 'sample-user',
    repos: REPOS.map(([name, description, language, hours, stars, extra], index) => ({
      id: index + 1,
      name,
      fullName: `${OWNER}/${name}`,
      description,
      url: HOME,
      isPrivate: false,
      isFork: false,
      isArchived: false,
      topics: [],
      language,
      stars,
      createdAt: ago(10_000),
      pushedAt: ago(hours),
      openTotal: count(pulls, name) + count(issues, name),
      canPush: true,
      ...extra,
    })),
    repoPage: 1,
    hasMoreRepos: false,
    leftOut: [],
    pulls: list(pulls),
    issues: list(issues),
    signals: {
      review: flagged('review'),
      failing: flagged('failing'),
      changes: flagged('changes'),
      ready: flagged('ready'),
      stale: flagged('stale'),
    },
    findings,
    health,
    problem: null,
    done: true,
  };
}
