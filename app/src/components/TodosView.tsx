import { type FormEvent, useId, useState } from 'react';
import { isAccountName, REVIEW_DAYS, STALE_DAYS } from '../github/api';
import { matchTodo } from '../lib/filter';
import { plural, timeAgo } from '../lib/format';
import { repoHref } from '../lib/route';
import type { Reason, ShownTodo, Todo } from '../lib/todos';
import { allInForks, ForkSwitch } from './ForkSwitch';
import { repoName, SearchBox } from './Items';
import { Icon } from './icons';
import { Empty, Loading } from './Notice';
import type { ViewProps } from './PullsView';

export const REASON_LABEL: Record<Reason, string> = {
  review: 'Needs review',
  failing: 'Checks failing',
  changes: 'Changes requested',
  ready: 'Ready to merge',
  stale: 'Stale',
  'finding-high': 'High severity',
  'finding-critical': 'Critical severity',
};
const REASONS = Object.keys(REASON_LABEL) as Reason[];

interface TodosProps extends ViewProps {
  open: ShownTodo[];
  ignored: ShownTodo[];
  username: string;
  isSample: boolean;
  onUsername: (name: string) => void;
  onPriority: (todo: Todo, priority: boolean) => void;
  onIgnore: (todo: Todo) => void;
  onRestore: (todo: Todo) => void;
}

export function TodosView(props: TodosProps) {
  const { account, data, open, ignored, username } = props;
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState<Reason | ''>('');
  const match = (todo: Todo) =>
    (!reason || todo.reasons.includes(reason)) && matchTodo(todo, query);
  const shown = open.filter(match);
  const cut = Object.values(data.signals ?? {}).some(
    (list) => list.total > list.items.length && list !== data.signals?.stale,
  );
  return (
    <section aria-labelledby="todos-title">
      <div className="section-head">
        <h1 id="todos-title">Todos</h1>
        <div className="switches">
          <ForkSwitch forks={props.forks} view="todos" />
          {!props.isSample && <Username value={username} onChange={props.onUsername} />}
        </div>
      </div>
      <div className="filters">
        <SearchBox value={query} onChange={setQuery} label="Filter todos" />
        <select
          aria-label="Reason"
          value={reason}
          onChange={(event) => setReason(event.target.value as Reason | '')}
        >
          <option value="">All reasons</option>
          {REASONS.map((name) => (
            <option key={name} value={name}>
              {REASON_LABEL[name]}
            </option>
          ))}
        </select>
      </div>
      {!data.signals && !data.done && <Loading label="Loading todos" />}
      {!data.signals && data.done && <Empty>Todos could not be worked out this time.</Empty>}
      {data.signals && shown.length === 0 && (
        <Empty>
          {open.length > 0
            ? 'No todo matches the filter.'
            : (allInForks(props.forks, 'todos', 'todo') ?? 'Nothing needs attention right now.')}
        </Empty>
      )}
      <ul className="items">
        {shown.map((todo) => (
          <TodoRow key={todo.id} todo={todo} account={account}>
            <button
              type="button"
              className={todo.priority ? 'button icon-only on' : 'button icon-only'}
              aria-pressed={todo.priority}
              aria-label={`Priority: ${todo.title}`}
              title={todo.priority ? 'Remove priority' : 'Make it a priority'}
              onClick={() => props.onPriority(todo, !todo.priority)}
            >
              <Icon name="star" filled={todo.priority} />
            </button>
            <button
              type="button"
              className="button icon-only"
              aria-label={`Ignore: ${todo.title}`}
              title="Ignore until something new happens"
              onClick={() => props.onIgnore(todo)}
            >
              <Icon name="hide" />
            </button>
          </TodoRow>
        ))}
      </ul>
      {cut && <p className="hint">Only the newest 100 pull requests for each reason are listed.</p>}
      {ignored.length > 0 && (
        <details className="ignored">
          <summary>{plural(ignored.length, 'ignored todo')}</summary>
          <ul className="items">
            {ignored.filter(match).map((todo) => (
              <TodoRow key={todo.id} todo={todo} account={account}>
                <button
                  type="button"
                  className="button"
                  aria-label={`Restore: ${todo.title}`}
                  onClick={() => props.onRestore(todo)}
                >
                  Restore
                </button>
              </TodoRow>
            ))}
          </ul>
        </details>
      )}
      <p className="hint">
        {username
          ? `Shows pull requests waiting for ${username}'s review and ones ${username} opened, plus serious findings.`
          : `Shows unreviewed pull requests from the last ${REVIEW_DAYS} days, failing checks, approved ones and serious findings. Pull requests quiet for ${STALE_DAYS} days are one todo.`}{' '}
        A todo goes away when its cause does. An ignored one returns for a new reason. Your choices
        stay in this browser.
      </p>
    </section>
  );
}

function TodoRow({
  todo,
  account,
  children,
}: {
  todo: ShownTodo;
  account: string;
  children: React.ReactNode;
}) {
  return (
    <li className={todo.priority ? 'item todo priority' : 'item todo'}>
      <div className="item-body">
        <a className="item-title" href={todo.url} target="_blank" rel="noreferrer">
          {todo.title}
        </a>
        <p className="meta">
          {todo.reasons.map((reason) => (
            <span key={reason} className={`reason ${reason}`}>
              {REASON_LABEL[reason]}
            </span>
          ))}
          {todo.repo && (
            <a className="repo-link" href={repoHref(account, repoName(todo.repo))}>
              {repoName(todo.repo)}
            </a>
          )}
          {todo.number !== null && <span>#{todo.number}</span>}
          {todo.createdAt && <span>{timeAgo(todo.createdAt)}</span>}
          {todo.returned && (
            <span className="tag">
              Back:{' '}
              {todo.returned === 'commits'
                ? 'new commits'
                : todo.returned.map((reason) => REASON_LABEL[reason].toLowerCase()).join(', ')}
            </span>
          )}
        </p>
      </div>
      <div className="actions">{children}</div>
    </li>
  );
}

function Username({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const [text, setText] = useState(value);
  const id = useId();
  const name = text.trim().replace(/^@/, '');
  const valid = name === '' || isAccountName(name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onChange(name);
  };
  return (
    <form className="username" onSubmit={submit}>
      <label htmlFor={id}>Only mine</label>
      <input
        id={id}
        value={text}
        placeholder="Your GitHub username"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={!valid}
        onChange={(event) => setText(event.target.value)}
      />
      {name !== value && (
        <button type="submit" className="button" disabled={!valid}>
          Apply
        </button>
      )}
      {value && name === value && (
        <button
          type="button"
          className="button"
          onClick={() => {
            setText('');
            onChange('');
          }}
        >
          Clear
        </button>
      )}
    </form>
  );
}
