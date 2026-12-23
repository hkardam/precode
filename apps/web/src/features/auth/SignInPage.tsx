import { Field } from '@cadence/ui';
import { api } from '../../lib/api.ts';
import { AuthForm } from './AuthForm.tsx';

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
          <Field label="Password">
            <input
              className="pc-input"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus={Boolean(email)}
            />
          </Field>
        </>
      )}
    </AuthForm>
  );
}
