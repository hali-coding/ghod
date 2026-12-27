import type { Item } from '../github/types';
import { timeAgo } from '../lib/format';
import { repoHref } from '../lib/route';
import { Icon } from './icons';

export const repoName = (fullName: string) => fullName.split('/')[1] ?? fullName;

export function ItemRow({
  item,
  account,
  showRepo = true,
}: {
  item: Item;
  account: string;
  showRepo?: boolean;
}) {
  return (
    <li className="item">
      <span className={`kind ${item.kind}`}>
        <Icon name={item.kind === 'pr' ? 'pull' : 'issue'} />
      </span>
      <div className="item-body">
        <a className="item-title" href={item.url} target="_blank" rel="noreferrer">
          {item.title}
        </a>
        <p className="meta">
          {showRepo && (
            <a className="repo-link" href={repoHref(account, repoName(item.repo))}>
              {repoName(item.repo)}
            </a>
          )}
          <span>#{item.number}</span>
          <span>{item.author}</span>
          {item.isDraft && <span className="tag">Draft</span>}
          {item.labels.slice(0, 3).map((label) => (
            <span className="tag" key={label.name}>
              <i style={{ background: `#${label.color}` }} />
              {label.name}
            </span>
          ))}
        </p>
      </div>
      <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>
        {timeAgo(item.createdAt)}
      </time>
    </li>
  );
}

export const SearchBox = ({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) => (
  <input
    type="search"
    className="search"
    value={value}
    placeholder={label}
    aria-label={label}
    onChange={(event) => onChange(event.target.value)}
  />
);

export function RepoSelect({
  repos,
  value,
  onChange,
}: {
  repos: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const names = [...new Set(repos)].sort((a, b) => a.localeCompare(b));
  return (
    <select
      aria-label="Repository"
      value={names.includes(value) ? value : ''}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">All repositories</option>
      {names.map((name) => (
        <option key={name} value={name}>
          {repoName(name)}
        </option>
      ))}
    </select>
  );
}
