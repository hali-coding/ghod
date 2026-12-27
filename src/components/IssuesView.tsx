import { useState } from 'react';
import { matchItem } from '../lib/filter';
import { allInForks, ForkSwitch } from './ForkSwitch';
import { ItemRow, RepoSelect, SearchBox } from './Items';
import { Empty, Loading } from './Notice';
import type { ViewProps } from './PullsView';

export function IssuesView({ account, data, forks }: ViewProps) {
  const [query, setQuery] = useState('');
  const [repo, setRepo] = useState('');
  const all = data.issues?.items ?? [];
  const shown = all.filter((item) => (!repo || item.repo === repo) && matchItem(item, query));
  return (
    <section aria-labelledby="issues-title">
      <div className="section-head">
        <h1 id="issues-title">Newest issues</h1>
        <ForkSwitch forks={forks} view="issues" />
      </div>
      <div className="filters">
        <SearchBox value={query} onChange={setQuery} label="Filter issues" />
        <RepoSelect repos={all.map((item) => item.repo)} value={repo} onChange={setRepo} />
      </div>
      {!data.issues && !data.done && <Loading label="Loading issues" />}
      {!data.issues && data.done && <Empty>Issues could not be read.</Empty>}
      {data.issues && shown.length === 0 && (
        <Empty>
          {all.length
            ? 'No issue matches the filter.'
            : (data.issues.total === 0 && allInForks(forks, 'issues', 'open issue')) ||
              'No open issues.'}
        </Empty>
      )}
      <ul className="items">
        {shown.map((item) => (
          <ItemRow key={item.id} item={item} account={account} />
        ))}
      </ul>
      {data.issues && data.issues.total > all.length && (
        <p className="hint">
          Read the newest {all.length} of {data.issues.total.toLocaleString('en')}. Open a
          repository to see its own list.
        </p>
      )}
    </section>
  );
}
