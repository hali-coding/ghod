import { useEffect, useId, useRef } from 'react';
import { LEAVE_OUT } from '../github/api';
import { plural } from '../lib/format';

interface SettingsDialogProps {
  showLeftOut: boolean;
  /** How many repositories in this account have the topic, as far as ghod has read. */
  leftOut: number;
  onLeftOut: (show: boolean) => void;
  onClose: () => void;
}

/** Choices that are too rare for a switch in the views. */
export function SettingsDialog({ showLeftOut, leftOut, onLeftOut, onClose }: SettingsDialogProps) {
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
    </dialog>
  );
}
