import { Field } from '@cadence/ui';
import { api } from '../../lib/api.ts';
import { AuthForm } from './AuthForm.tsx';
import { PasswordField } from './PasswordField.tsx';

export function SignInPage() {
  return (
    <AuthForm
      title="Sign in"
      submit={{ label: 'Sign in', pendingLabel: 'Signing in…' }}
      onSubmit={(field) => api.login({ email: field('email'), password: field('password') })}
      other={{ question: 'New to Cadence?', label: 'Create an account', to: '/sign-up' }}
    >
      {(email) => (
        <>
          <Field label="Email">
            <input
              className="pc-input"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={email}
              autoFocus={!email}
            />
          </Field>
          <PasswordField autoComplete="current-password" autoFocus={Boolean(email)} />
        </>
      )}
    </AuthForm>
  );
}
