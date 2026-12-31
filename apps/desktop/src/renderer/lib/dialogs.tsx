import { Button, Dialog, Field, type ButtonProps } from '@cadence/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { messageOf } from './desktop.ts';
import { Store, useStore } from './store.ts';

interface Shown {
  id: number;
  render: (close: () => void) => ReactNode;
}

const shown = new Store<readonly Shown[]>([]);
let nextId = 1;

/** Shows a dialog from anywhere, also outside React. */
export function showDialog(render: Shown['render']) {
  shown.set([...shown.get(), { id: nextId++, render }]);
}

export function DialogHost() {
  return useStore(shown).map(({ id, render }) => (
    <div key={id}>{render(() => shown.set(shown.get().filter((dialog) => dialog.id !== id)))}</div>
  ));
}

interface Choice<T extends string> {
  value: T;
  label: string;
  variant?: ButtonProps['variant'];
}

/** Resolves to null when the dialog is closed without choosing. */
export function choose<T extends string>(title: string, text: string, choices: Choice<T>[]): Promise<T | null> {
  return new Promise((resolve) =>
    showDialog((close) => {
      const answer = (value: T | null) => {
        resolve(value);
        close();
      };
      return (
        <Dialog
          title={title}
          onClose={() => answer(null)}
          actions={
            <>
              <span className="pc-spacer" />
              <Button variant="ghost" onClick={() => answer(null)}>
                Cancel
              </Button>
              {choices.map(({ value, label, variant }) => (
                <Button key={value} variant={variant} onClick={() => answer(value)}>
                  {label}
                </Button>
              ))}
            </>
          }
        >
          <p className="dialog-text">{text}</p>
        </Dialog>
      );
    }),
  );
}

export const confirm = async (title: string, text: string, action: string) =>
  (await choose(title, text, [{ value: 'yes', label: action, variant: 'danger' }])) === 'yes';

export function showError(title: string, error: unknown) {
  showDialog((close) => (
    <Dialog
      title={title}
      onClose={close}
      actions={
        <>
          <span className="pc-spacer" />
          <Button variant="primary" onClick={close}>
            Close
          </Button>
        </>
      }
    >
      <pre className="dialog-error">{messageOf(error)}</pre>
    </Dialog>
  ));
}

/** Runs an action, and shows why when it fails. Tells whether it worked. */
export async function attempt(failure: string, action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    showError(failure, error);
    return false;
  }
}

interface NameRequest {
  title: string;
  label: string;
  action: string;
  initial?: string;
  /** The dialog stays open with the message when this fails. */
  onSubmit: (name: string) => Promise<void>;
}

export const askName = (request: NameRequest) => showDialog((close) => <NameDialog {...request} onClose={close} />);

function NameDialog({ title, label, action, initial = '', onSubmit, onClose }: NameRequest & { onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Runs after the dialog has opened, which puts the focus on its first button. Selects the name without the folder
  // and the extension.
  useEffect(() => {
    const start = initial.lastIndexOf('/') + 1;
    const dot = initial.lastIndexOf('.');
    input.current!.focus();
    input.current!.setSelectionRange(start, dot > start ? dot : initial.length);
  }, [initial]);

  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="name-form" variant="primary">
            {action}
          </Button>
        </>
      }
    >
      <form
        id="name-form"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('name')).trim();
          if (!name) return setError('Type a name.');
          onSubmit(name).then(onClose, (reason: unknown) => setError(messageOf(reason)));
        }}
      >
        <Field label={label}>
          <input
            ref={input}
            name="name"
            className="pc-input pc-mono"
            defaultValue={initial}
            spellCheck={false}
          />
        </Field>
      </form>
    </Dialog>
  );
}
