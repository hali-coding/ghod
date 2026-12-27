import type { Item, ItemList, SignalName, Signals } from '../github/types';
import { FINDING_TYPES, type Finding, type FindingsByRepo } from '../github/types';
import { isComplete } from './counts';

export type Reason = SignalName | 'finding-high' | 'finding-critical';

export interface Todo {
  id: string;
  reasons: Reason[];
  title: string;
  url: string;
  repo: string | null;
  number: number | null;
  createdAt: string | null;
  isDependabot: boolean;
  pull: Item | null;
  finding: Finding | null;
}

/** The only part of a todo kept in the browser. */
export interface Choice {
  priority?: boolean;
  ignored?: { reasons: Reason[]; commit?: string };
}
export type Choices = Record<string, Choice>;

export interface ShownTodo extends Todo {
  priority: boolean;
  /** Set when an ignored todo came back, with what brought it back. */
  returned: Reason[] | 'commits' | null;
}

const ORDER: Reason[] = [
  'finding-critical',
  'failing',
  'changes',
  'finding-high',
  'review',
  'ready',
  'stale',
];
const rank = (todo: Todo) => Math.min(...todo.reasons.map((reason) => ORDER.indexOf(reason)));

export const pullId = (item: Pick<Item, 'repo' | 'number'>) => `pr:${item.repo}#${item.number}`;
export const findingId = (finding: Finding) => `${finding.type}:${finding.repo}#${finding.number}`;
export const STALE_ID = 'stale';

/** Turns what GitHub reported into todos: one per pull request, one per serious finding. */
export function buildTodos(
  signals: Signals,
  findings: FindingsByRepo,
  options: { login: string; showDependabot: boolean; staleUrl: string },
): Todo[] {
  const pulls = new Map<string, Todo>();
  for (const reason of ['failing', 'changes', 'review', 'ready'] as const) {
    for (const item of signals[reason]?.items ?? []) {
      if (item.isDependabot && !options.showDependabot) continue;
      const id = pullId(item);
      const known = pulls.get(id);
      if (known) {
        known.reasons.push(reason);
        continue;
      }
      pulls.set(id, {
        id,
        reasons: [reason],
        title: item.title,
        url: item.url,
        repo: item.repo,
        number: item.number,
        createdAt: item.createdAt,
        isDependabot: item.isDependabot,
        pull: item,
        finding: null,
      });
    }
  }
  const todos = [...pulls.values()];

  for (const cells of Object.values(findings)) {
    for (const type of FINDING_TYPES) {
      for (const finding of cells[type]?.findings ?? []) {
        if (finding.severity !== 'critical' && finding.severity !== 'high') continue;
        todos.push({
          id: findingId(finding),
          reasons: [finding.severity === 'critical' ? 'finding-critical' : 'finding-high'],
          title: finding.title,
          url: finding.url,
          repo: finding.repo,
          number: null,
          createdAt: finding.createdAt,
          isDependabot: false,
          pull: null,
          finding,
        });
      }
    }
  }

  const stale = staleCount(signals.stale, options.showDependabot);
  if (stale > 0) {
    todos.push({
      id: STALE_ID,
      reasons: ['stale'],
      title: `${stale} pull request${stale === 1 ? ' has' : 's have'} had no activity for 30 days`,
      url: options.staleUrl,
      repo: null,
      number: null,
      createdAt: null,
      isDependabot: false,
      pull: null,
      finding: null,
    });
  }
  return todos;
}

function staleCount(list: ItemList | undefined, showDependabot: boolean): number {
  if (!list) return 0;
  // Beyond the first 100 only GitHub's total is known, which includes Dependabot and forks.
  if (showDependabot || !isComplete(list)) return list.total;
  return list.items.filter((item) => !item.isDependabot).length;
}

/** Applies the person's choices: splits off ignored todos and pins priorities to the top. */
export function applyChoices(
  todos: Todo[],
  choices: Choices,
  commits: Record<string, string> = {},
): { open: ShownTodo[]; ignored: ShownTodo[] } {
  const open: ShownTodo[] = [];
  const ignored: ShownTodo[] = [];
  for (const todo of todos) {
    const choice = choices[todo.id];
    const priority = Boolean(choice?.priority);
    if (!choice?.ignored) {
      open.push({ ...todo, priority, returned: null });
      continue;
    }
    const before = choice.ignored;
    const fresh = todo.reasons.filter((reason) => {
      // Becoming less severe is not a reason to bring a finding back.
      if (reason === 'finding-high' && before.reasons.includes('finding-critical')) return false;
      return !before.reasons.includes(reason);
    });
    const latest = commits[todo.id];
    const pushed = Boolean(before.commit && latest && before.commit !== latest);
    if (fresh.length > 0) open.push({ ...todo, priority, returned: fresh });
    else if (pushed) open.push({ ...todo, priority, returned: 'commits' });
    else ignored.push({ ...todo, priority, returned: null });
  }
  open.sort(
    (a, b) =>
      Number(b.priority) - Number(a.priority) ||
      rank(a) - rank(b) ||
      (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
  );
  return { open, ignored };
}

/**
 * Forgets choices whose cause is gone, so a pull request or finding that reopens starts fresh.
 * Only acts where the complete list was read; a missing entry in a partial list proves nothing.
 */
export function pruneChoices(
  choices: Choices,
  pulls: ItemList | null,
  findings: FindingsByRepo,
): Choices {
  const openPulls = pulls && isComplete(pulls) ? new Set(pulls.items.map(pullId)) : null;
  const kept = Object.entries(choices).filter(([id]) => {
    if (id.startsWith('pr:')) return !openPulls || openPulls.has(id);
    const match = /^(dependabot|code|secret):(.+)#\d+$/.exec(id);
    if (!match) return true;
    const cell = findings[match[2] as string]?.[match[1] as (typeof FINDING_TYPES)[number]];
    if (cell?.state !== 'ok' || cell.more) return true;
    return cell.findings.some((finding) => findingId(finding) === id);
  });
  return kept.length === Object.keys(choices).length ? choices : Object.fromEntries(kept);
}
