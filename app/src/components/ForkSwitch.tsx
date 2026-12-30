import type { ForkCounts } from '../lib/forks';
import { plural } from '../lib/format';
import type { View } from '../lib/route';

export interface ForkState {
  show: boolean;
  counts: ForkCounts;
  onChange: (show: boolean) => void;
}

const NONE: Record<View, string> = {
  pulls: 'no pull requests in forks',
  repos: 'no forks',
  issues: 'no issues in forks',
  findings: 'no findings in forks',
  todos: 'no todos in forks',
};

/** One setting for every view. The text says what it changes here, even when that is nothing. */
export const ForkSwitch = ({ forks, view }: { forks: ForkState; view: View }) => {
  const count = forks.counts[view];
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        aria-checked={forks.show}
        checked={forks.show}
        onChange={(event) => forks.onChange(event.target.checked)}
      />
      Forks
      {count !== null && count > 0 && (
        <span className="muted">
          {count} {forks.show ? 'shown' : 'hidden'}
        </span>
      )}
      {count === 0 && <span className="muted">{NONE[view]}</span>}
    </label>
  );
};

/** Why a list is empty when hiding forks emptied it, or null when that is not the reason. */
export function allInForks(
  forks: ForkState,
  view: View,
  one: string,
  many?: string,
): string | null {
  const count = forks.counts[view];
  if (forks.show || !count) return null;
  const subject =
    count === 1 ? `The only ${one} is in a fork` : `All ${plural(count, one, many)} are in forks`;
  return `${subject}. Turn ${view === 'pulls' ? 'on Forks under Show' : 'the switch on'} to see ${count === 1 ? 'it' : 'them'}.`;
}
