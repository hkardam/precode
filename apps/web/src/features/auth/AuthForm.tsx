import type { Me } from '@cadence/contracts';
import { Button } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormEvent, ReactNode } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { messageOf, queries } from '../../lib/api.ts';

/** Only follows links back into this app, never to another site. */
const safePath = (path: string | null) => (path && /^\/(?![/\\])/.test(path) ? path : '/');

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="sign-in">
      <title>{`${title} · Cadence`}</title>
      <div className="pc-card sign-in__card">
        <div className="pc-nav__brand">
          <span className="pc-nav__mark" />
          Cadence
        </div>
        <h1 className="title">{title}</h1>
        {children}
      </div>
    </main>
  );
}

interface AuthFormProps {
  title: string;
  submit: { label: string; pendingLabel: string };
  /** Gets what was typed, and resolves to whoever is signed in now. */
  onSubmit: (field: (name: string) => string) => Promise<Me>;
  /** Shown below the form, for people who are on the wrong page. */
  other: { question: string; label: string; to: '/sign-in' | '/sign-up' };
  /** Receives the address to start with, for example from an invitation. */
  children: (email: string) => ReactNode;
}

/** What signing in and signing up share. Both continue to the page someone was on their way to. */
export function AuthForm({ title, submit, onSubmit, other, children }: AuthFormProps) {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const location = useLocation();
  const email = (location.state as { email?: string } | null)?.email ?? '';
  const me = useQuery(queries.me());
  const enter = useMutation({
    mutationFn: (form: FormData) => onSubmit((name) => String(form.get(name) ?? '')),
    onSuccess: (user) => client.setQueryData(queries.me().queryKey, user),
  });

  if (me.data) return <Navigate to={safePath(params.get('next'))} replace />;

  return (
    <AuthCard title={title}>
      <form
        className="stack-sm"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          enter.mutate(new FormData(event.currentTarget));
        }}
      >
        {children(email)}
        {enter.isError && (
          <p className="form-error" role="alert">
            {messageOf(enter.error)}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={enter.isPending}>
          {enter.isPending ? submit.pendingLabel : submit.label}
        </Button>
      </form>
      <p className="small pc-muted">
        {other.question}{' '}
        <Link to={{ pathname: other.to, search: location.search }} state={location.state}>
          {other.label}
        </Link>
      </p>
    </AuthCard>
  );
}
