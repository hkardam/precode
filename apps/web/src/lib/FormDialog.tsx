import { Button, Dialog } from '@cadence/ui';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { messageOf } from './api.ts';

export interface FormDialogProps {
  title: string;
  action: string;
  isDangerous?: boolean;
  onSubmit: (form: FormData) => Promise<void>;
  /** Runs after every attempt, also a failed one. */
  onSettled?: () => unknown;
  onClose: () => void;
  children: ReactNode;
}

/** Closes once the change is saved. A failure is shown next to the buttons, and what was typed stays. */
export function FormDialog({ title, action, isDangerous = false, onSubmit, onSettled, onClose, children }: FormDialogProps) {
  const change = useMutation({ mutationFn: onSubmit, onSuccess: onClose, onSettled });
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          {change.isError && (
            <p className="form-error" role="alert">
              {messageOf(change.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dialog-form" variant={isDangerous ? 'danger' : 'primary'} disabled={change.isPending}>
            {action}
          </Button>
        </>
      }
    >
      <form
        id="dialog-form"
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate(new FormData(event.currentTarget));
        }}
      >
        {children}
      </form>
    </Dialog>
  );
}
