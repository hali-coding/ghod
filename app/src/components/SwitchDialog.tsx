import { useEffect, useId, useRef } from 'react';
import { SAMPLE, viewHref } from '../lib/route';
import { AccountForm } from './AccountForm';

/** Opens another account. The start page is only for people with nothing to resume. */
export function SwitchDialog({ isSample, onClose }: { isSample: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    element?.querySelector('input')?.focus();
  }, []);
  const close = () => dialog.current?.close();
  return (
    <dialog ref={dialog} className="dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <div className="dialog-head">
        <h2 id={`${id}-title`}>Open another account</h2>
        <button type="button" className="button" onClick={close}>
          Close
        </button>
      </div>
      <AccountForm onOpen={close} />
      {!isSample && (
        <p className="hint">
          <a href={viewHref(SAMPLE, 'pulls')}>Look around with sample data</a>
        </p>
      )}
    </dialog>
  );
}
