import { SAMPLE, viewHref } from '../lib/route';
import type { Theme } from '../lib/storage';
import { AccountForm } from './AccountForm';
import { ThemeButton } from './ThemeButton';

interface StartProps {
  invalid: string | null;
  lastAccount: string;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}

export const Start = ({ invalid, lastAccount, theme, onTheme }: StartProps) => (
  <main className="start">
    <div className="start-theme">
      <ThemeButton theme={theme} onTheme={onTheme} />
    </div>
    <h1>GitHub OpenDash</h1>
    <p className="lead">
      ghod shows the open pull requests, issues, security findings and todos of a whole GitHub
      account.
    </p>
    {invalid && <p className="field-error">“{invalid}” can't be a GitHub name.</p>}
    <AccountForm large initial={lastAccount} />
    <p className="hint">
      Public repositories need no sign-in. Add a read-only key later for private repositories and
      security findings.
    </p>
    <a className="button" href={viewHref(SAMPLE, 'pulls')}>
      Look around with sample data
    </a>
  </main>
);
