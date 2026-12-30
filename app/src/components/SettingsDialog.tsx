import { useEffect, useId, useRef } from 'react';
import { LEAVE_OUT } from '../github/api';
import type { Limits } from '../github/client';
import { clock, plural } from '../lib/format';

interface SettingsDialogProps {
  showLeftOut: boolean;
  /** How many repositories in this account have the topic, as far as ghod has read. */
  leftOut: number;
  hasKey: boolean;
  limits: Limits;
  onLeftOut: (show: boolean) => void;
  onClose: () => void;
}

/** Choices that are too rare for a switch in the views. */
export function SettingsDialog({
  showLeftOut,
  leftOut,
  hasKey,
  limits,
  onLeftOut,
  onClose,
}: SettingsDialogProps) {
  const core = limits.core;
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <div className="dialog-head">
        <h2 id={`${id}-title`}>Settings</h2>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          aria-checked={showLeftOut}
          aria-describedby={`${id}-hint`}
          checked={showLeftOut}
          onChange={(event) => onLeftOut(event.target.checked)}
        />
        Show {LEAVE_OUT} repositories
      </label>
      <p id={`${id}-hint`} className="hint">
        Shows repositories with the {LEAVE_OUT} topic in every view, marked with *.{' '}
        {leftOut > 0 && `${plural(leftOut, 'repository', 'repositories')} here.`}
      </p>
      {core && (
        <p className="hint">
          {core.remaining.toLocaleString('en')} of {core.limit.toLocaleString('en')} GitHub requests
          left this hour {hasKey ? 'with your key' : 'without a key'}. Resets at{' '}
          {clock(core.resetAt)}.
        </p>
      )}
    </dialog>
  );
}
