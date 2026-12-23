import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './primitives.tsx';

export interface DialogProps {
  title: string;
  onClose: () => void;
  /** Buttons at the bottom. Point submit buttons at the form with its id. */
  actions: ReactNode;
  children: ReactNode;
}

/** Built on <dialog>, which handles focus, Escape and blocking the page behind it. */
export function Dialog({ title, onClose, actions, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog ref={ref} className="pc-card modal" aria-labelledby={titleId} onClose={onClose}>
      <div className="pc-card__head">
        <h2 className="pc-card__title" id={titleId}>
          {title}
        </h2>
        <span className="pc-spacer" />
        <Button variant="ghost" size="sm" icon="close" aria-label="Close" onClick={onClose} />
      </div>
      <div className="pc-card__body">{children}</div>
      <div className="modal__foot">{actions}</div>
    </dialog>
  );
}
