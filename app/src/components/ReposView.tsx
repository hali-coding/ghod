import { type ReactNode, useState } from 'react';
import { LEAVE_OUT } from '../github/api';
import {
  type CellState,
  FINDING_TYPES,
  type FindingCell,
  type FindingType,
  type Repo,
} from '../github/types';
import { countFindings, countRepo } from '../lib/counts';
import { matchRepo } from '../lib/filter';
import { plural, timeAgo } from '../lib/format';
import type { HealthMap } from '../lib/health';
import type { Dashboard } from '../lib/load';
import type { ShownTypes } from '../lib/pullTypes';
import { repoHref } from '../lib/route';
import { type RepoSort, sortRepos } from '../lib/sort';
import { ForkSwitch } from './ForkSwitch';
import { HealthBadge, HealthHint } from './Health';
import { SearchBox } from './Items';
import { Icon } from './icons';
import { Empty, Loading } from './Notice';
import type { ViewProps } from './PullsView';
import { RepoMarks } from './RepoMarks';

export const TYPE_LABEL: Record<FindingType, string> = {
  dependabot: 'Dependabot',
  code: 'Code scanning',
  secret: 'Secrets',
};
export const STATE_LABEL: Record<Exclude<CellState, 'ok'>, string> = {
  loading: 'Loading',
  'needs-key': 'Needs a key',
  'no-access': 'No access',
  off: 'Off',
  'off-or-no-access': 'Off or no access',
  error: 'Not read',
};

const Value = ({
  value,
  label,
  tone,
}: {
  value: ReactNode;
  label: string;
  tone: 'pr' | 'issue' | 'finding' | 'none';
}) => (
  <span className={`value ${tone}`}>
    <b>{value}</b>
    <small>{label}</small>
  </span>
);

const Cell = ({ cell, label }: { cell: FindingCell | undefined; label: string }) => {
  if (cell?.state === 'ok') {
    const count = cell.findings.length;
    return (
      <Value
        value={`${count}${cell.more ? '+' : ''}`}
        label={label}
        tone={count ? 'finding' : 'none'}
      />
    );
  }
  return (
    <span className="value unknown">
      <b>{STATE_LABEL[cell?.state ?? 'loading']}</b>
      <small>{label}</small>
    </span>
  );
};

export function Counters({
  repo,
  data,
  showTypes,
  compact,
}: {
  repo: Repo;
  data: Dashboard;
  showTypes: ShownTypes;
  compact?: boolean;
}) {
  const counts = countRepo(repo, data.pulls, showTypes);
  const cells = data.findings[repo.fullName];
  const pending = data.done ? '?' : '·';
  if (compact) {
    const found = countFindings(cells);
    return (
      <span className="mini">
        {counts.combined !== null ? (
          <span title="Pull requests and issues together">{counts.combined} open</span>
        ) : (
          <>
            <span className="pr" title="Open pull requests">
              <Icon name="pull" />
              {counts.pulls ?? pending}
            </span>
            <span className="issue" title="Open issues">
              <Icon name="issue" />
              {counts.issues ?? pending}
            </span>
          </>
        )}
        {found.known && (
          <span className="finding" title="Security findings that could be read">
            <Icon name="finding" />
            {found.count}
            {found.more ? '+' : ''}
          </span>
        )}
      </span>
    );
  }
  const needsKey = cells && FINDING_TYPES.every((type) => cells[type].state === 'needs-key');
  return (
    <div className="values">
      {counts.combined !== null ? (
        <span className="value pair">
          <b>{counts.combined.toLocaleString('en')}</b>
          <small>PRs and issues</small>
        </span>
      ) : (
        <>
          <Value
            value={counts.pulls ?? pending}
            label={counts.hidden ? `PRs, ${counts.hidden} hidden` : 'PRs'}
            tone={counts.pulls ? 'pr' : 'none'}
          />
          <Value
            value={counts.issues ?? pending}
            label="Issues"
            tone={counts.issues ? 'issue' : 'none'}
          />
        </>
      )}
      {needsKey ? (
        <span className="value unknown wide">
          <b>Needs a key</b>
          <small>Security findings</small>
        </span>
      ) : (
        FINDING_TYPES.map((type) => (
          <Cell key={type} cell={cells?.[type]} label={TYPE_LABEL[type]} />
        ))
      )}
    </div>
  );
}

export function RepoTags({ repo }: { repo: Repo }) {
  return (
    <>
      {repo.isPrivate && <span className="tag">Private</span>}
      {repo.isFork && <span className="tag">Fork</span>}
      {repo.isArchived && <span className="tag">Archived</span>}
    </>
  );
}

export function ReposView({
  account,
  data,
  showTypes,
  forks,
  running,
  health,
  hasKey,
  leftOut,
  showLeftOut,
  loadingMore,
  onMore,
  openKey,
}: ViewProps & {
  health: HealthMap;
  hasKey: boolean;
  leftOut: number;
  showLeftOut: boolean;
  loadingMore: boolean;
  onMore: () => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RepoSort>('pulls');
  const repos = sortRepos(
    data.repos.filter((repo) => matchRepo(repo, query)),
    sort,
    data,
    showTypes,
    health,
  );
  const needsKey = Object.values(data.findings).some((c) => c.dependabot.state === 'needs-key');
  return (
    <section aria-labelledby="repos-title">
      <div className="section-head">
        <h1 id="repos-title">Repositories</h1>
        <div className="switches">
          {needsKey && (
            <button type="button" className="link" onClick={openKey}>
              Add a key to see security findings
            </button>
          )}
          <ForkSwitch forks={forks} view="repos" />
        </div>
      </div>
      <div className="filters">
        <SearchBox value={query} onChange={setQuery} label="Filter repositories" />
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(event) => setSort(event.target.value as RepoSort)}
        >
          <option value="pulls">Open PRs, then code scanning</option>
          <option value="pushed">Most active</option>
          <option value="open">Most open work</option>
          <option value="findings">Most findings</option>
          <option value="health">Health, worst first</option>
          <option value="name">Name</option>
        </select>
      </div>
      <HealthHint repos={data.repos} health={health} hasKey={hasKey} openKey={openKey} />
      {leftOut > 0 && (
        <p className="hint">
          {showLeftOut
            ? `* ${plural(leftOut, 'repository', 'repositories')} with the ${LEAVE_OUT} topic, shown because of a choice in Settings.`
            : `${plural(leftOut, 'repository', 'repositories')} left out by ${leftOut === 1 ? 'its' : 'their'} ${LEAVE_OUT} topic. Settings can show ${leftOut === 1 ? 'it' : 'them'}.`}
        </p>
      )}
      {data.repos.length === 0 && !data.done && <Loading label="Loading repositories" />}
      {data.repos.length === 0 && data.done && (
        <Empty>
          {forks.counts.repos
            ? 'Every repository read so far is a fork. Turn the switch on to see them.'
            : `Every repository read so far is left out by its ${LEAVE_OUT} topic.`}
        </Empty>
      )}
      {data.repos.length > 0 && repos.length === 0 && (
        <Empty>No repository matches the filter.</Empty>
      )}
      <ul className="repo-list">
        {repos.map((repo) => (
          <li key={repo.id}>
            <div className="repo-text">
              <p className="repo-title">
                <a href={repoHref(account, repo.name)}>{repo.name}</a>
                <RepoMarks repo={repo} running={running} />
                <RepoTags repo={repo} />
                <HealthBadge health={health[repo.fullName]} />
              </p>
              {repo.description && <p className="repo-desc">{repo.description}</p>}
              <p className="meta">
                {repo.language && <span>{repo.language}</span>}
                {repo.pushedAt && <span>Pushed {timeAgo(repo.pushedAt)}</span>}
              </p>
            </div>
            <Counters repo={repo} data={data} showTypes={showTypes} />
          </li>
        ))}
      </ul>
      {data.hasMoreRepos && (
        <button
          type="button"
          className="button wide"
          onClick={onMore}
          disabled={loadingMore || !data.done}
        >
          {loadingMore ? 'Loading…' : 'Load 50 more repositories'}
        </button>
      )}
    </section>
  );
}
