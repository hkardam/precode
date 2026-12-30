import { Icon } from '@cadence/ui';
import { type InputHTMLAttributes, useId, useState } from 'react';

type PasswordFieldProps = { hint?: string } & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'autoComplete' | 'autoFocus' | 'minLength' | 'maxLength'
>;

/** A password input with a button that shows what was typed. */
export function PasswordField({ hint, ...input }: PasswordFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const action = shown ? 'Hide password' : 'Show password';
  // Not a Field: its label wraps everything, so the button would become part of the input's name.
  return (
    <div className="field">
      <label htmlFor={id}>Password</label>
      <div className="password">
        <input
          {...input}
          id={id}
          className="pc-input"
          name="password"
          type={shown ? 'text' : 'password'}
          required
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={hint && `${id}-hint`}
        />
        <button
          type="button"
          className="password__toggle"
          aria-label={action}
          title={action}
          onClick={() => setShown(!shown)}
        >
          <Icon name={shown ? 'hide' : 'view'} />
        </button>
      </div>
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}
