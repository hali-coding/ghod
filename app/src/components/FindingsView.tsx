import { useState } from 'react';
import {
  type CellState,
  FINDING_TYPES,
  type Finding,
  type FindingType,
  type Severity,
} from '../github/types';
import { matchFinding } from '../lib/filter';
import { plural, timeAgo } from '../lib/format';
import type { Dashboard } from '../lib/load';
import { repoHref } from '../lib/route';
import { allInForks, ForkSwitch } from './ForkSwitch';
import { RepoSelect, repoName, SearchBox } from './Items';
import { Icon } from './icons';
import { Empty, Loading, Notice } from './Notice';
import type { ViewProps } from './PullsView';
import { STATE_LABEL, TYPE_LABEL } from './ReposView';

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'unknown'];

export const FindingRow = ({
  finding,
  account,
  showRepo = true,
}: {
  finding: Finding;
  account: string;
  showRepo?: boolean;
}) => (
  <li className="item">
    <span className={`severity ${finding.severity}`}>
      {finding.severity === 'unknown' ? 'unrated' : finding.severity}
    </span>
    <div className="item-body">
      <a className="item-title" href={finding.url} target="_blank" rel="noreferrer">
        {finding.title}
      </a>
      <p className="meta">
        {showRepo && (
          <a className="repo-link" href={repoHref(account, repoName(finding.repo))}>
            {repoName(finding.repo)}
          </a>
        )}
        <span>{TYPE_LABEL[finding.type]}</span>
        {finding.detail && <span>{finding.detail}</span>}
      </p>
    </div>
    <time dateTime={finding.createdAt}>{timeAgo(finding.createdAt)}</time>
  </li>
);

/** One line per source, so a missing result never passes for a clean one. */
export function Coverage({ findings }: { findings: Dashboard['findings'] }) {
  const all = Object.values(findings);
  if (all.length === 0) return null;
  return (
    <dl className="coverage">
      {FINDING_TYPES.map((type) => {
        const states = new Map<CellState, number>();
        for (const cells of all) {
          const { state } = cells[type];
          states.set(state, (states.get(state) ?? 0) + 1);
        }
        const read = states.get('ok') ?? 0;
        states.delete('ok');
        const rest = [...states].map(
          ([state, count]) =>
            `${STATE_LABEL[state as keyof typeof STATE_LABEL].toLowerCase()} ${count}`,
        );
        return (
          <div key={type}>
            <dt>{TYPE_LABEL[type]}</dt>
            <dd>
              Read in {read} of {plural(all.length, 'repository', 'repositories')}
              {rest.length > 0 && <span className="muted"> ({rest.join(', ')})</span>}
              {type === 'secret' && read > 0 && (
                <span className="muted">. GitHub leaves out generic patterns.</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function FindingsView({ account, data, openKey, forks }: ViewProps) {
  const [query, setQuery] = useState('');
  const [repo, setRepo] = useState('');
  const [type, setType] = useState<FindingType | ''>('');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const cells = Object.values(data.findings);
  const all = cells.flatMap((one) => FINDING_TYPES.flatMap((name) => one[name].findings));
  const shown = all
    .filter(
      (finding) =>
        (!repo || finding.repo === repo) &&
        (!type || finding.type === type) &&
        (!severity || finding.severity === severity) &&
        matchFinding(finding, query),
    )
    .sort(
      (a, b) =>
        SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  const states = cells.flatMap((one) => FINDING_TYPES.map((name) => one[name].state));
  const needsKey = states.length > 0 && states.every((state) => state === 'needs-key');
  const loading = !data.done && (states.length === 0 || states.includes('loading'));
  return (
    <section aria-labelledby="findings-title">
      <div className="section-head">
        <h1 id="findings-title">Security findings</h1>
        <ForkSwitch forks={forks} view="findings" />
      </div>
      {needsKey ? (
        <Notice
          tone="info"
          title="Security findings need a key"
          action={
            <button type="button" className="button primary" onClick={openKey}>
              Add a key
            </button>
          }
        >
          GitHub only shows them to people with access, even for public repositories.
        </Notice>
      ) : (
        <>
          <Coverage findings={data.findings} />
          <div className="filters">
            <SearchBox value={query} onChange={setQuery} label="Filter findings" />
            <select
              aria-label="Severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value as Severity | '')}
            >
              <option value="">All severities</option>
              {SEVERITIES.slice(0, 4).map((name) => (
                <option key={name} value={name}>
                  {name[0]?.toUpperCase() + name.slice(1)}
                </option>
              ))}
            </select>
            <select
              aria-label="Kind"
              value={type}
              onChange={(event) => setType(event.target.value as FindingType | '')}
            >
              <option value="">All kinds</option>
              {FINDING_TYPES.map((name) => (
                <option key={name} value={name}>
                  {TYPE_LABEL[name]}
                </option>
              ))}
            </select>
            <RepoSelect repos={all.map((one) => one.repo)} value={repo} onChange={setRepo} />
          </div>
          {loading && shown.length === 0 && <Loading label="Loading findings" />}
          {!loading && shown.length === 0 && (
            <Empty>
              {all.length > 0
                ? 'No finding matches the filter.'
                : (allInForks(
                    forks,
                    'findings',
                    'finding ghod could read',
                    'findings ghod could read',
                  ) ??
                  (states.includes('ok')
                    ? 'No open findings where ghod could look.'
                    : 'No findings could be read. The list above says why.'))}
            </Empty>
          )}
          <ul className="items">
            {shown.map((finding) => (
              <FindingRow
                key={`${finding.type}${finding.repo}${finding.number}`}
                finding={finding}
                account={account}
              />
            ))}
          </ul>
          <p className="hint">
            <Icon name="hide" /> Secret values are never requested or shown. GitHub gives secrets no
            severity, so ghod lists them as high.
          </p>
        </>
      )}
    </section>
  );
}
