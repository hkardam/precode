import { minPasswordLength } from '@cadence/contracts';
import { Field } from '@cadence/ui';
import { api } from '../../lib/api.ts';
import { AuthForm } from './AuthForm.tsx';
import { PasswordField } from './PasswordField.tsx';

export function SignUpPage() {
  return (
    <AuthForm
      title="Create an account"
      submit={{ label: 'Create account', pendingLabel: 'Creating…' }}
      onSubmit={(field) => api.signUp({ name: field('name'), email: field('email'), password: field('password') })}
      other={{ question: 'Already have an account?', label: 'Sign in', to: '/sign-in' }}
    >
      {(email) => (
        <>
          <Field label="Name">
            <input className="pc-input" name="name" autoComplete="name" required maxLength={120} autoFocus />
          </Field>
          <Field label="Email">
            <input
              className="pc-input"
              name="email"
              type="email"
              autoComplete="username"
              required
              maxLength={254}
              defaultValue={email}
            />
          </Field>
          <PasswordField
            hint={`At least ${minPasswordLength} characters.`}
            autoComplete="new-password"
            minLength={minPasswordLength}
            maxLength={200}
          />
        </>
      )}
    </AuthForm>
  );
}
