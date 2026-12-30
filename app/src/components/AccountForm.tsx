import { type FormEvent, useId, useState } from 'react';
import { isAccountName } from '../github/api';
import { viewHref } from '../lib/route';

/** Accepts a name, @name or a github.com link. */
export const toAccountName = (text: string) =>
  text
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\/(orgs\/)?/i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');

export function AccountForm({ initial = '', onOpen }: { initial?: string; onOpen?: () => void }) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState(false);
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = toAccountName(text);
    if (!isAccountName(name)) {
      setError(true);
      return;
    }
    setText(name);
    window.location.hash = viewHref(name, 'pulls');
    onOpen?.();
  };
  return (
    <form className="account-form" onSubmit={submit}>
      <label htmlFor={id}>GitHub user or organization</label>
      <div className="field-row">
        <input
          id={id}
          value={text}
          placeholder="Name, such as vitejs"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(false);
          }}
        />
        <button type="submit" className="button primary">
          Open
        </button>
      </div>
      {error && (
        <p className="field-error" id={`${id}-error`}>
          Enter a GitHub name: letters, numbers and hyphens.
        </p>
      )}
    </form>
  );
}
