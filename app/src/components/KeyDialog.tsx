import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { getAccount, getRepos, getViewer } from '../github/api';
import { createClient } from '../github/client';
import {
  type CheckResult,
  checkKey,
  createKeyUrl,
  DEFAULT_PERMISSIONS,
  isBadKey,
  type KeyReport,
  looksLikeKey,
  PERMISSIONS,
  type PermissionId,
} from '../lib/key';
import { toProblem } from '../lib/load';

const RESULT: Record<CheckResult, string> = {
  works: 'Works',
  'public-only': 'Works for public repositories; private ones not tested',
  off: 'Switched off in the repository that was tested',
  refused: 'Not allowed by this key or your role',
  unclear: 'Switched off, or not allowed. GitHub does not say which',
};
const EXPIRY = [7, 30, 90, 366];

interface KeyDialogProps {
  account: string;
  isSample: boolean;
  currentKey: string | null;
  onSave: (key: string, remember: boolean) => void;
  onForget: () => void;
  onClose: () => void;
}

export function KeyDialog(props: KeyDialogProps) {
  const { account, currentKey } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [chosen, setChosen] = useState<PermissionId[]>(DEFAULT_PERMISSIONS);
  const [days, setDays] = useState(30);
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<KeyReport | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const value = key.trim();
    if (!looksLikeKey(value)) {
      setError('That does not look like a GitHub key. New ones start with github_pat_.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      const client = createClient({ token: value });
      const viewer = (await getViewer(client)) ?? '';
      const target = await getAccount(client, account);
      const { repos } = await getRepos(client, target, viewer);
      setReport(await checkKey(client, viewer, repos));
      setKey('');
      props.onSave(value, remember);
    } catch (reason) {
      const problem = toProblem(reason);
      setError(
        isBadKey(reason)
          ? 'GitHub did not accept this key. Check that all of it was copied.'
          : problem.kind === 'offline'
            ? 'Could not reach GitHub. Check your connection.'
            : 'GitHub refused the request. Check that the key belongs to this account.',
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="dialog key-dialog"
      aria-labelledby={`${id}-title`}
      onClose={props.onClose}
    >
      <div className="dialog-head">
        <h2 id={`${id}-title`}>{report ? 'Key added' : `Add a key for ${account}`}</h2>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>

      {props.isSample ? (
        <p>Sample data needs no key. Open a real account first, then add a key for it.</p>
      ) : report ? (
        <Report report={report} />
      ) : (
        <>
          <p>
            A read-only key lets ghod show private repositories and security findings. It can't
            change anything on GitHub.
          </p>
          <section>
            <h3>1. Create it on GitHub</h3>
            <fieldset>
              <legend>What ghod may read</legend>
              {PERMISSIONS.map((permission) => (
                <label key={permission.id} className="check">
                  <input
                    type="checkbox"
                    checked={chosen.includes(permission.id)}
                    onChange={(event) =>
                      setChosen((current) =>
                        event.target.checked
                          ? [...current, permission.id]
                          : current.filter((one) => one !== permission.id),
                      )
                    }
                  />
                  {permission.label}
                </label>
              ))}
            </fieldset>
            <p className="hint">
              Contents is only for checking branches in private repositories. It also lets the key
              read their code. Without it, everything else works.
            </p>
            <label className="inline">
              Expires after
              <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                {EXPIRY.map((value) => (
                  <option key={value} value={value}>
                    {value} days
                  </option>
                ))}
              </select>
            </label>
            <p>
              GitHub opens with all of this filled in. There, choose <b>All repositories</b> or pick
              some, then select <b>Generate token</b> and copy it.
            </p>
            <a
              className="button primary"
              href={createKeyUrl(account, chosen, days)}
              target="_blank"
              rel="noreferrer"
            >
              Create API key on GitHub
            </a>
          </section>
          <form onSubmit={save}>
            <h3>2. Paste it here</h3>
            <label htmlFor={`${id}-key`}>Key</label>
            <input
              id={`${id}-key`}
              type="password"
              value={key}
              placeholder="github_pat_…"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby={`${id}-error`}
              onChange={(event) => {
                setKey(event.target.value);
                setError('');
              }}
            />
            <p id={`${id}-error`} className="field-error" role="alert">
              {error}
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              Remember on this device
            </label>
            <p className="hint">
              {remember
                ? 'Stored in this browser until you remove it. Avoid this on a shared computer.'
                : 'Forgotten when you close this tab.'}{' '}
              The key is only ever sent to api.github.com.
            </p>
            <button type="submit" className="button primary" disabled={checking || !key.trim()}>
              {checking ? 'Checking…' : 'Check and add'}
            </button>
          </form>
        </>
      )}

      {currentKey && (
        <div className="dialog-foot">
          <button
            type="button"
            className="button danger"
            onClick={() => {
              props.onForget();
              dialog.current?.close();
            }}
          >
            Forget the key
          </button>
          <span className="hint">
            Removes it from this browser. Delete it on GitHub to stop it working.
          </span>
        </div>
      )}
    </dialog>
  );
}

function Report({ report }: { report: KeyReport }) {
  return (
    <>
      <p>
        Signed in as <b>{report.viewer}</b>.{' '}
        {report.repo
          ? `Tested on ${report.repo}:`
          : 'The key gives access to no repositories here, so nothing could be tested.'}
      </p>
      <ul className="report">
        {report.results.map((one) => (
          <li key={one.id} className={one.result}>
            <b>{one.label}</b>
            <span>{RESULT[one.result]}</span>
          </li>
        ))}
      </ul>
      {report.results.some((one) => one.result === 'refused' || one.result === 'unclear') && (
        <p className="hint">
          Common causes: the permission was not ticked, an organization has yet to approve the key,
          or you are not an owner or security manager. Other repositories may answer differently.
        </p>
      )}
    </>
  );
}
