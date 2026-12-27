import type { Finding, Item, Repo } from '../github/types';
import type { Todo } from './todos';

const words = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
const matches = (query: string, ...fields: (string | null | undefined)[]) => {
  const text = fields.filter(Boolean).join(' ').toLowerCase();
  return words(query).every((word) => text.includes(word));
};

/** Every word must appear somewhere in the title, repository, author, number or labels. */
export const matchItem = (item: Item, query: string) =>
  matches(
    query,
    item.title,
    item.repo,
    item.author,
    `#${item.number}`,
    ...item.labels.map((label) => label.name),
  );
export const matchRepo = (repo: Repo, query: string) =>
  matches(query, repo.fullName, repo.description, repo.language);
export const matchFinding = (finding: Finding, query: string) =>
  matches(query, finding.title, finding.detail, finding.repo, finding.severity);
export const matchTodo = (todo: Todo, query: string) =>
  matches(query, todo.title, todo.repo, todo.pull?.author, todo.number ? `#${todo.number}` : '');
