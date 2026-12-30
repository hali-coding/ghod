import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons';

export interface ShowOption {
  id: string;
  label: string;
  shown: boolean;
  /** Null when not known. */
  count: number | null;
  onChange: (shown: boolean) => void;
}

/** One button for every show or hide choice, so more of them take no more room. */
export function ShowMenu({ options, hidden }: { options: ShowOption[]; hidden: number }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="show-menu" ref={root}>
      <button
        type="button"
        className="button"
        ref={button}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        Show
        {hidden > 0 && <span className="muted">{hidden.toLocaleString('en')} hidden</span>}
        <Icon name="chevron" />
      </button>
      {open && (
        <fieldset id={id} className="show-panel">
          <legend className="visually-hidden">Pull requests to show</legend>
          {options.map((option) => (
            <label key={option.id} className="switch">
              <span className="show-name">{option.label}</span>
              {option.count !== null && <span className="muted">{option.count}</span>}
              <input
                type="checkbox"
                role="switch"
                aria-checked={option.shown}
                checked={option.shown}
                onChange={(event) => option.onChange(event.target.checked)}
              />
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
