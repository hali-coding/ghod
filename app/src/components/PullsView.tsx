import { useState } from 'react';
import { visiblePulls } from '../lib/counts';
import { matchItem } from '../lib/filter';
import { plural, timeAgo } from '../lib/format';
import type { Dashboard } from '../lib/load';
import { repoHref, viewHref } from '../lib/route';
import type { Running } from '../lib/running';
import type { ShownTodo } from '../lib/todos';
import { allInForks, type ForkState, ForkSwitch } from './ForkSwitch';
import { ItemRow, RepoSelect, SearchBox } from './Items';
import { Empty, Loading } from './Notice';
import { RepoMarks } from './RepoMarks';
import { Counters } from './ReposView';
import { REASON_LABEL } from './TodosView';

export interface ViewProps {
  account: string;
  data: Dashboard;
  showDependabot: boolean;
  openKey: () => void;
  forks: ForkState;
  running: Running;
}

const FIRST = 40;

export function PullsView({
  account,
  data,
  showDependabot,
  forks,
  running,
  todos,
  onDependabot,
}: ViewProps & { todos: ShownTodo[]; onDependabot: (show: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [repo, setRepo] = useState('');
  const [limit, setLimit] = useState(FIRST);
  const all = data.pulls?.items ?? [];
  const bots = all.filter((item) => item.isDependabot).length;
  const shown = visiblePulls(all, showDependabot).filter(
    (item) => (!repo || item.repo === repo) && matchItem(item, query),
  );
  return (
    <div className="home">
      <section aria-labelledby="pulls-title">
        <div className="section-head">
          <h1 id="pulls-title">Newest pull requests</h1>
          <div className="switches">
            <ForkSwitch forks={forks} view="pulls" />
            <label className="switch">
              <input
                type="checkbox"
                role="switch"
                aria-checked={showDependabot}
                checked={showDependabot}
                onChange={(event) => onDependabot(event.target.checked)}
              />
              Dependabot
              {bots > 0 && (
                <span className="muted">
                  {bots} {showDependabot ? 'shown' : 'hidden'}
                </span>
              )}
            </label>
          </div>
        </div>
        <div className="filters">
          <SearchBox value={query} onChange={setQuery} label="Filter pull requests" />
          <RepoSelect repos={all.map((item) => item.repo)} value={repo} onChange={setRepo} />
        </div>
        {!data.pulls && !data.done && <Loading label="Loading pull requests" />}
        {!data.pulls && data.done && <Empty>Pull requests could not be read.</Empty>}
        {data.pulls && shown.length === 0 && (
          <Empty>
            {all.length === 0
              ? (data.pulls.total === 0 && allInForks(forks, 'pulls', 'open pull request')) ||
                'No open pull requests.'
              : !showDependabot && bots === all.length
                ? `All ${plural(bots, 'open pull request')} here come from Dependabot. Turn the switch on to see them.`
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
                <Counters repo={one} data={data} showDependabot={showDependabot} compact />
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
