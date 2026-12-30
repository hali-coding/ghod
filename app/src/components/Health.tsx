import type { Repo } from '../github/types';
import { plural } from '../lib/format';
import {
  ACTIVE_DAYS,
  type Check,
  type Gap,
  type Health,
  type HealthMap,
  isUnchecked,
  type Level,
  type RuleId,
} from '../lib/health';

const LEVEL_LABEL: Record<Level, string> = {
  ok: 'OK',
  attention: 'Needs attention',
  critical: 'Critical',
  sos: 'SOS',
};
const GAP_LABEL: Record<Gap, string> = {
  loading: 'Loading',
  'needs-key': 'Not checked, needs a key',
  'no-access': 'Not checked, the key may not read this',
  failed: 'Not checked, could not be read',
  'too-many': 'Partly checked, too many to read',
};

const PERMISSION: Record<RuleId, string> = {
  'pull-age': 'Pull requests',
  pulls: 'Pull requests',
  'branch-age': 'Contents',
  branches: 'Contents',
  issues: 'Issues',
  'issue-age': 'Issues',
};

const amount = (check: Check, value: number) =>
  check.unit ? plural(value, check.unit) : value.toLocaleString('en');
const shown = (check: Check) => {
  if (check.value === null) return check.gap ? '?' : 'None';
  return `${check.gap ? 'At least ' : ''}${amount(check, check.value)}`;
};
const describe = (check: Check) =>
  `${check.label}: ${shown(check)}, over ${amount(check, check.limit)}`;

/** Says nothing when no rule is broken, as that can also mean that not all were checked. */
export function HealthBadge({ health }: { health: Health | undefined }) {
  if (!health || health.level === 'ok') return null;
  const broken = health.checks.filter((check) => check.level !== 'ok').map(describe);
  return (
    <span className={`health ${health.level}`} title={broken.join('\n')}>
      {LEVEL_LABEL[health.level]}
    </span>
  );
}

/** What the healthcheck could not look at in the listed repositories. */
export function HealthHint({
  repos,
  health,
  hasKey,
  openKey,
}: {
  repos: Repo[];
  health: HealthMap;
  hasKey: boolean;
  openKey: () => void;
}) {
  const count = (gaps: Gap[]) =>
    repos.filter((repo) =>
      health[repo.fullName]?.checks.some(
        (check) => isUnchecked(check) && check.gap !== null && gaps.includes(check.gap),
      ),
    ).length;
  const name = (value: number) => plural(value, 'repository', 'repositories');
  const refused = count(['no-access']);
  const partly = count(['too-many', 'failed']);
  if (repos.length === 0 || (hasKey && refused + partly === 0)) return null;
  return (
    <p className="hint">
      {!hasKey && (
        <>
          Without a key, the healthcheck covers pull requests and issues only. Branches are not
          checked.{' '}
          <button type="button" className="link" onClick={openKey}>
            Add a key to check branches
          </button>{' '}
        </>
      )}
      {refused > 0 &&
        `Not everything is checked in ${name(refused)}: the key lacks a permission there, named on the repository's page. `}
      {partly > 0 && `The healthcheck could not read everything in ${name(partly)}.`}
    </p>
  );
}

export function HealthSection({
  health,
  openKey,
}: {
  health: Health | undefined;
  openKey: () => void;
}) {
  if (!health) return null;
  const open = health.checks.filter(isUnchecked);
  return (
    <section>
      <h2>Health</h2>
      <p>
        {health.level !== 'ok' ? (
          <HealthBadge health={health} />
        ) : open.length === 0 ? (
          'Healthy: every check passed.'
        ) : open.some((check) => check.gap === 'loading') ? (
          'Checking…'
        ) : (
          'No problem found, but not everything was checked.'
        )}
      </p>
      <ul className="checks">
        {health.checks.map((check) => (
          <li key={check.id}>
            <span>{check.label}</span>
            <b>{shown(check)}</b>
            <span>
              {isUnchecked(check) ? (
                <span className="hint">{GAP_LABEL[check.gap as Gap]}</span>
              ) : check.level === 'ok' ? (
                <span className="hint">OK, limit {amount(check, check.limit)}</span>
              ) : (
                <>
                  <span className={`health ${check.level}`}>{LEVEL_LABEL[check.level]}</span>{' '}
                  <span className="hint">over {amount(check, check.limit)}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {open.some((check) => check.gap === 'needs-key') && (
        <p className="hint">
          Without a key, only pull requests and issues are checked.{' '}
          <button type="button" className="link" onClick={openKey}>
            Add a key
          </button>
        </p>
      )}
      {open.some((check) => check.gap === 'no-access') && (
        <p className="hint">
          To check the rest, the key needs these permissions here:{' '}
          {[
            ...new Set(
              open.filter((one) => one.gap === 'no-access').map((one) => PERMISSION[one.id]),
            ),
          ].join(', ')}
          .
        </p>
      )}
      <p className="hint">
        A branch is active for {ACTIVE_DAYS} days after its last commit. The default branch is not
        counted.
      </p>
    </section>
  );
}
