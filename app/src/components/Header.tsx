import type { Limits } from '../github/client';
import { clock } from '../lib/format';
import type { Dashboard } from '../lib/load';
import { SAMPLE, viewHref } from '../lib/route';
import type { Theme } from '../lib/storage';
import { Icon } from './icons';
import { ThemeButton } from './ThemeButton';

/** Below this share of GitHub's limit, the header says what is left. Settings always does. */
const LOW = 0.1;

interface HeaderProps {
  account: string;
  data: Dashboard;
  hasKey: boolean;
  limits: Limits;
  readAt: number | null;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onRefresh: () => void;
  onKey: () => void;
  onSwitch: () => void;
  onSettings: () => void;
}

export function Header(props: HeaderProps) {
  const { account, data, hasKey, limits, readAt } = props;
  const isSample = account === SAMPLE;
  const core = limits.core;
  return (
    <header className="topbar">
      <a href={viewHref(account, 'pulls')} className="wordmark">
        GitHub OpenDash <small>ghod</small>
      </a>
      <div className="identity">
        {data.account?.avatarUrl && <img src={data.account.avatarUrl} alt="" />}
        <span className="identity-name">{data.account?.login ?? (isSample ? '' : account)}</span>
        {data.account && (
          <span className="muted identity-kind">
            {data.account.kind === 'Organization' ? 'Organization' : 'Personal account'}
          </span>
        )}
        <button
          type="button"
          className="button icon-only"
          aria-label="Open another account"
          title="Open another account"
          onClick={props.onSwitch}
        >
          <Icon name="switch" />
        </button>
      </div>
      <div className="topbar-tools">
        {core && core.remaining < core.limit * LOW && (
          <span
            className="muted limit"
            title={`GitHub allows ${core.limit} requests an hour ${hasKey ? 'with your key' : 'without a key'}. Resets at ${clock(core.resetAt)}.`}
          >
            {core.remaining.toLocaleString('en')} of {core.limit.toLocaleString('en')} requests left
          </span>
        )}
        {!isSample && (
          <button
            type="button"
            className="button icon-only"
            aria-label="Refresh"
            title={readAt ? `Read at ${clock(readAt)}. Click to refresh.` : 'Refresh'}
            onClick={props.onRefresh}
            disabled={!data.done}
          >
            <Icon name="refresh" />
          </button>
        )}
        <ThemeButton theme={props.theme} onTheme={props.onTheme} />
        <button
          type="button"
          className="button icon-only"
          aria-label="Settings"
          title="Settings"
          onClick={props.onSettings}
        >
          <Icon name="settings" />
        </button>
        <button
          type="button"
          className={hasKey ? 'button' : 'button primary'}
          onClick={props.onKey}
        >
          <Icon name="key" />
          <span className="key-text">{hasKey ? 'Key added' : 'Add a key'}</span>
        </button>
      </div>
    </header>
  );
}
