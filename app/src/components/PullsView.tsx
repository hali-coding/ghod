import { useState } from 'react';
import { matchItem } from '../lib/filter';
import { plural, timeAgo } from '../lib/format';
import type { Dashboard } from '../lib/load';
import { PULL_TYPES, type PullType, type ShownTypes, visiblePulls } from '../lib/pullTypes';
import { repoHref, viewHref } from '../lib/route';
import type { Running } from '../lib/running';
import type { ShownTodo } from '../lib/todos';
import { allInForks, type ForkState } from './ForkSwitch';
import { ItemRow, RepoSelect, SearchBox } from './Items';
import { Empty, Loading } from './Notice';
import { RepoMarks } from './RepoMarks';
import { Counters } from './ReposView';
import { ShowMenu, type ShowOption } from './ShowMenu';
import { REASON_LABEL } from './TodosView';

export interface ViewProps {
  account: string;
  data: Dashboard;
  showTypes: ShownTypes;
  openKey: () => void;
  forks: ForkState;
  running: Running;
}

const FIRST = 40;

export function PullsView({
  account,
  data,
  showTypes,
  forks,
  running,
  todos,
  onType,
}: ViewProps & { todos: ShownTodo[]; onType: (type: PullType, shown: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [repo, setRepo] = useState('');
  const [limit, setLimit] = useState(FIRST);
  const all = data.pulls?.items ?? [];
  const ofShownTypes = visiblePulls(all, showTypes);
  const hiddenByType = all.length - ofShownTypes.length;
  const options: ShowOption[] = [
    ...PULL_TYPES.map((type) => ({
      id: type.id,
      label: type.label,
      shown: showTypes[type.id],
      count: data.pulls && all.filter(type.matches).length,
      onChange: (value: boolean) => onType(type.id, value),
    })),
    // Hidden by repository and in every view, so not one of the types.
    {
      id: 'forks',
      label: 'Forks',
      shown: forks.show,
      count: forks.counts.pulls,
      onChange: forks.onChange,
    },
  ];
  const shown = ofShownTypes.filter(
    (item) => (!repo || item.repo === repo) && matchItem(item, query),
  );
  return (
    <div className="home">
      <section aria-labelledby="pulls-title">
        <div className="section-head">
          <h1 id="pulls-title">Newest pull requests</h1>
        </div>
        <div className="filters">
          <SearchBox value={query} onChange={setQuery} label="Filter pull requests" />
          <RepoSelect repos={all.map((item) => item.repo)} value={repo} onChange={setRepo} />
          <ShowMenu
            options={options}
            hidden={hiddenByType + (forks.show ? 0 : (forks.counts.pulls ?? 0))}
          />
        </div>
        {!data.pulls && !data.done && <Loading label="Loading pull requests" />}
        {!data.pulls && data.done && <Empty>Pull requests could not be read.</Empty>}
        {data.pulls && shown.length === 0 && (
          <Empty>
            {all.length === 0
              ? (data.pulls.total === 0 && allInForks(forks, 'pulls', 'open pull request')) ||
                'No open pull requests.'
              : hiddenByType === all.length
                ? `${hiddenByType === 1 ? 'The only open pull request here is' : `All ${plural(hiddenByType, 'open pull request')} here are`} hidden. Choose what to see under Show.`
                : 'No pull request matches the filter.'}
          </Empty>
        )}
        <ul className="items">
          {shown.slice(0, limit).map((item) => (
            <ItemRow key={item.id} item={item} account={account} />
          ))}
        </ul>
        {shown.length > limit && (
          <button type="button" className="button wide" onClick={() => setLimit(limit + FIRST)}>
            Show {Math.min(FIRST, shown.length - limit)} more
          </button>
        )}
        {data.pulls && data.pulls.total > all.length && (
          <p className="hint">
            Read the newest {all.length} of {data.pulls.total.toLocaleString('en')}. Open a
            repository to see its own list.
          </p>
        )}
      </section>
      <aside>
        <section aria-labelledby="rail-todos">
          <div className="rail-head">
            <h2 id="rail-todos">Needs attention</h2>
            <a href={viewHref(account, 'todos')}>All todos</a>
          </div>
          {!data.signals && !data.done && <Loading rows={3} label="Loading todos" />}
          {data.signals && todos.length === 0 && <Empty>Nothing needs attention.</Empty>}
          <ul className="rail-list">
            {todos.slice(0, 5).map((todo) => (
              <li key={todo.id}>
                <a href={todo.url} target="_blank" rel="noreferrer">
                  {todo.title}
                </a>
                <span className="meta">
                  {todo.reasons.map((reason) => REASON_LABEL[reason]).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="rail-repos">
          <div className="rail-head">
            <h2 id="rail-repos">Most active</h2>
            <a href={viewHref(account, 'repos')}>All repositories</a>
          </div>
          {data.repos.length === 0 && !data.done && (
            <Loading rows={4} label="Loading repositories" />
          )}
          <ul className="rail-list repos">
            {data.repos.slice(0, 6).map((one) => (
              <li key={one.id}>
                <span className="rail-repo">
                  <a href={repoHref(account, one.name)}>{one.name}</a>
                  <RepoMarks repo={one} running={running} />
                </span>
                <span className="meta">{one.pushedAt ? timeAgo(one.pushedAt) : 'No pushes'}</span>
                <Counters repo={one} data={data} showTypes={showTypes} compact />
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
