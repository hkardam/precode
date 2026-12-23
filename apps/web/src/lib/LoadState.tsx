import { Button, EmptyState } from '@precode/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { messageOf } from './api.ts';

/** Covers loading and failure, so pages only describe what they look like with data. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <div className="pc-card" role="alert">
        <EmptyState title="This didn’t load">
          <p>{messageOf(query.error)}</p>
          <p className="empty__action">
            <Button onClick={() => void query.refetch()}>Try again</Button>
          </p>
        </EmptyState>
      </div>
    );
  }
  return (
    <p className="pc-muted" role="status">
      Loading…
    </p>
  );
}
