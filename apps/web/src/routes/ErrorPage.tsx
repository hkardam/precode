import { EmptyState } from '@precode/ui';
import { Link } from 'react-router';

function MessagePage({ title, message }: { title: string; message: string }) {
  return (
    <main className="sign-in">
      <title>{`${title} · PreCode`}</title>
      <div className="pc-card sign-in__card">
        <EmptyState title={title}>
          <p>{message}</p>
          <p className="empty__action">
            <Link to="/">Go to the dashboard</Link>
          </p>
        </EmptyState>
      </div>
    </main>
  );
}

export const ErrorPage = () => (
  <MessagePage title="Something went wrong" message="Reload the page. Saved work is not affected." />
);

export const NotFoundPage = () => (
  <MessagePage title="There’s no page here" message="The link may be old or mistyped." />
);
