import { roleLabels } from '@precode/contracts';
import { Avatar, Button, Icon, type IconName } from '@precode/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useMe } from '../features/auth/useMe.ts';
import { api, messageOf, queries } from '../lib/api.ts';
import { Loaded } from '../lib/LoadState.tsx';
import { showToast } from '../lib/toast.ts';

export function AppShell() {
  const location = useLocation();
  const me = useQuery(queries.me());
  if (me.data === null) {
    const next = location.pathname + location.search;
    return <Navigate to={next === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  return (
    <Loaded query={me}>
      {() => (
        <div className="pc-shell">
          <Navigation />
          <main className="pc-main" id="main">
            <Outlet />
          </main>
        </div>
      )}
    </Loaded>
  );
}

function Navigation() {
  const me = useMe();
  const dashboard = useQuery(queries.dashboard());
  const waiting = (dashboard.data?.toWrite.length ?? 0) + (dashboard.data?.toReview.length ?? 0);
  return (
    <nav className="pc-nav" aria-label="Main">
      <div className="pc-nav__brand">
        <span className="pc-nav__mark" />
        PreCode
      </div>
      <NavItem to="/" icon="dashboard">
        Dashboard
        {waiting > 0 && (
          <span className="pc-count" title={`${waiting} waiting on you`}>
            {waiting}
          </span>
        )}
      </NavItem>
      <NavItem to="/tasks" icon="tasks">
        Tasks
      </NavItem>
      <NavItem to="/projects" icon="projects">
        Projects
      </NavItem>
      <span className="pc-spacer" />
      <div className="pc-nav__user">
        <div className="pc-row-flex pc-nav__me">
          <Avatar name={me.name} />
          <div>
            <div className="body-strong">{me.name}</div>
            <div className="hint">{roleLabels[me.role]}</div>
          </div>
        </div>
        <div className="pc-row-flex">
          <ThemeButton />
          <SignOutButton />
        </div>
      </div>
    </nav>
  );
}

function NavItem({ to, icon, children }: { to: string; icon: IconName; children: ReactNode }) {
  return (
    <NavLink to={to} end={to === '/'} className="pc-nav__item">
      <Icon name={icon} />
      {children}
    </NavLink>
  );
}

function ThemeButton() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'light');
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={next === 'dark' ? 'moon' : 'sun'}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        localStorage.setItem('precode-theme', next);
        setTheme(next);
      }}
    >
      {next === 'dark' ? 'Dark' : 'Light'}
    </Button>
  );
}

function SignOutButton() {
  const client = useQueryClient();
  const signOut = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      client.setQueryData(queries.me().queryKey, null);
      // Forget everything this person could see, so the next one never gets a glimpse of it.
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
    onError: (error) => showToast(messageOf(error), 'error'),
  });
  return (
    <Button variant="ghost" size="sm" icon="logout" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
      Sign out
    </Button>
  );
}
