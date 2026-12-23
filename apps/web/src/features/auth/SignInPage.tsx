import type { LoginInput } from '@cadence/contracts';
import { Button, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';

/** Shown by the development server only. Production builds leave this list out. */
const sampleAccounts = import.meta.env.DEV
  ? [
      ['aarav', 'Aarav, developer'],
      ['neha', 'Neha, reviewer'],
      ['jia', 'Jia, admin'],
      ['sam', 'Sam, guest'],
    ]
  : [];

/** Only follows links back into this app, never to another site. */
const safePath = (path: string | null) => (path && /^\/(?![/\\])/.test(path) ? path : '/');

export function SignInPage() {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const me = useQuery(queries.me());
  const signIn = useMutation({
    mutationFn: (input: LoginInput) => api.login(input),
    onSuccess: (user) => client.setQueryData(queries.me().queryKey, user),
  });

  if (me.data) return <Navigate to={safePath(params.get('next'))} replace />;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    signIn.mutate({ email: String(form.get('email')), password: String(form.get('password')) });
  }

  return (
    <main className="sign-in">
      <title>Sign in · Cadence</title>
      <form className="pc-card sign-in__card" onSubmit={onSubmit}>
        <div className="pc-nav__brand">
          <span className="pc-nav__mark" />
          Cadence
        </div>
        <h1 className="title">Sign in</h1>
        <Field label="Email">
          <input className="pc-input" name="email" type="email" autoComplete="username" required autoFocus />
        </Field>
        <Field label="Password">
          <input className="pc-input" name="password" type="password" autoComplete="current-password" required />
        </Field>
        {signIn.isError && (
          <p className="form-error" role="alert">
            {messageOf(signIn.error)}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={signIn.isPending}>
          {signIn.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
        {sampleAccounts.length > 0 && (
          <div className="sign-in__samples">
            <span className="hint">Sample accounts (development only)</span>
            {sampleAccounts.map(([name, label]) => (
              <Button
                key={name}
                size="sm"
                disabled={signIn.isPending}
                onClick={() => signIn.mutate({ email: `${name}@cadence.test`, password: 'cadence' })}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </form>
    </main>
  );
}
