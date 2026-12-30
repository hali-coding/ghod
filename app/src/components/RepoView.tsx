import { useEffect, useState } from 'react';
import { getRepoItems } from '../github/api';
import type { Client } from '../github/client';
import { FINDING_TYPES, type ItemList } from '../github/types';
import type { Copies } from '../lib/copies';
import { isComplete } from '../lib/counts';
import { plural } from '../lib/format';
import type { HealthMap } from '../lib/health';
import { visiblePulls } from '../lib/pullTypes';
import { viewHref } from '../lib/route';
import type { ShownTodo } from '../lib/todos';
import { FindingRow } from './FindingsView';
import { HealthSection } from './Health';
import { ItemRow } from './Items';
import { Empty, Loading } from './Notice';
import type { ViewProps } from './PullsView';
import { RepoMarks } from './RepoMarks';
import { Counters, RepoTags, STATE_LABEL, TYPE_LABEL } from './ReposView';
import { REASON_LABEL } from './TodosView';

/**
 * Uses the account-wide list when it is complete, and only otherwise spends a search on this
 * repository.
 */
function useRepoItems(
  list: ItemList | null,
  ready: boolean,
  fullName: string,
  kind: 'pr' | 'issue',
  client: Client | null,
): ItemList | 'loading' | 'failed' {
  const enough = list !== null && isComplete(list);
  const [own, setOwn] = useState<{ name: string; list: ItemList | 'failed' } | null>(null);
  useEffect(() => {
    if (!ready || enough || !client) return;
    let live = true;
    getRepoItems(client, fullName, kind)
      .then((result) => live && setOwn({ name: fullName, list: result }))
      .catch(() => live && setOwn({ name: fullName, list: 'failed' }));
    return () => {
      live = false;
    };
  }, [ready, enough, client, fullName, kind]);
  if (enough) {
    const items = list.items.filter((item) => item.repo === fullName);
    return { items, total: items.length, partial: false };
  }
  return own?.name === fullName ? own.list : 'loading';
}

export function RepoView({
  account,
  data,
  showTypes,
  openKey,
  name,
  todos,
  client,
  canMark,
  copies,
  running,
  health,
  onMark,
}: ViewProps & {
  health: HealthMap;
  name: string;
  todos: ShownTodo[];
  client: Client | null;
  /** False for GitHub's own forks, which leave nothing to choose. */
  canMark: (id: number) => boolean;
  copies: Copies;
  onMark: (fullName: string, fork: boolean) => void;
}) {
  const repo = data.repos.find((one) => one.name.toLowerCase() === name.toLowerCase());
  const fullName = repo?.fullName ?? `${data.account?.login ?? account}/${name}`;
  const pulls = useRepoItems(data.pulls, data.done, fullName, 'pr', client);
  const issues = useRepoItems(data.issues, data.done, fullName, 'issue', client);
  const cells = data.findings[fullName];
  const original = repo?.isFork && canMark(repo.id) ? copies[fullName] : null;
  const own = todos.filter((todo) => todo.repo === fullName);

  const itemSection = (title: string, list: ItemList | 'loading' | 'failed', none: string) => {
    const items = typeof list === 'string' ? [] : visiblePulls(list.items, showTypes);
    const hidden = typeof list === 'string' ? 0 : list.items.length - items.length;
    return (
      <section>
        <h2>{title}</h2>
        {list === 'loading' && <Loading rows={3} label={`Loading ${title.toLowerCase()}`} />}
        {list === 'failed' && <Empty>Could not be read. Try refreshing in a minute.</Empty>}
        {typeof list !== 'string' && items.length === 0 && (
          <Empty>
            {hidden
              ? `${plural(hidden, 'pull request')} hidden by the choices under Show on the Pull requests tab.`
              : none}
          </Empty>
        )}
        <ul className="items">
          {items.map((item) => (
            <ItemRow key={item.id} item={item} account={account} showRepo={false} />
          ))}
        </ul>
        {typeof list !== 'string' && list.total > list.items.length && (
          <p className="hint">
            Showing the newest {list.items.length} of {list.total.toLocaleString('en')}.
          </p>
        )}
      </section>
    );
  };

  return (
    <article className="repo-page">
      <p className="crumb">
        <a href={viewHref(account, 'repos')}>Repositories</a>
      </p>
      <div className="section-head">
        <h1>
          {repo?.name ?? name} {repo && <RepoMarks repo={repo} running={running} />}{' '}
          {repo && <RepoTags repo={repo} />}
        </h1>
        <div className="switches">
          {repo && canMark(repo.id) && (
            <button type="button" className="link" onClick={() => onMark(fullName, !repo.isFork)}>
              {repo.isFork ? 'Not a fork' : 'Treat as fork'}
            </button>
          )}
          <a
            className="button"
            href={repo?.url ?? `https://github.com/${fullName}`}
            target="_blank"
            rel="noreferrer"
          >
            Open on GitHub
          </a>
        </div>
      </div>
      {repo?.description && <p className="repo-desc">{repo.description}</p>}
      {original && (
        <p className="hint">
          Treated as a fork: looks like a copy of{' '}
          <a href={`https://github.com/${original}`} target="_blank" rel="noreferrer">
            {original}
          </a>
        </p>
      )}
      {repo && <Counters repo={repo} data={data} showTypes={showTypes} />}
      {!repo && data.done && (
        <Empty>
          This repository is not among the {data.repos.length} loaded, so its findings are not
          shown. <a href={viewHref(account, 'repos')}>Load more repositories</a> to include it.
        </Empty>
      )}
      <HealthSection health={health[fullName]} openKey={openKey} />
      {own.length > 0 && (
        <section>
          <h2>Todos</h2>
          <ul className="plain">
            {own.map((todo) => (
              <li key={todo.id}>
                <span className={`reason ${todo.reasons[0]}`}>
                  {todo.reasons.map((reason) => REASON_LABEL[reason]).join(', ')}
                </span>{' '}
                {todo.title}
              </li>
            ))}
          </ul>
        </section>
      )}
      {itemSection('Pull requests', pulls, 'No open pull requests.')}
      {itemSection('Issues', issues, 'No open issues.')}
      {cells && (
        <section>
          <h2>Security findings</h2>
          {cells.dependabot.state === 'needs-key' ? (
            <Empty>
              These need a key.{' '}
              <button type="button" className="link" onClick={openKey}>
                Add a key
              </button>
            </Empty>
          ) : (
            FINDING_TYPES.map((type) => {
              const cell = cells[type];
              return (
                <div key={type} className="finding-group">
                  <h3>{TYPE_LABEL[type]}</h3>
                  {cell.state !== 'ok' && <Empty>{STATE_LABEL[cell.state]}.</Empty>}
                  {cell.state === 'ok' && cell.findings.length === 0 && (
                    <Empty>No open findings.</Empty>
                  )}
                  <ul className="items">
                    {cell.findings.map((finding) => (
                      <FindingRow
                        key={finding.number}
                        finding={finding}
                        account={account}
                        showRepo={false}
                      />
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </section>
      )}
    </article>
  );
}
