import { EmptyState } from '@cadence/ui';
import type { ReactNode } from 'react';
import { useProject } from './useProject.ts';

/** For whoever follows a link to a tab they don't have. The server refuses them as well. */
export function MaintainersOnly({ children }: { children: ReactNode }) {
  if (useProject().can.manage) return children;
  return (
    <div className="pc-card">
      <EmptyState title="Only for maintainers">Ask a maintainer of this project if you need something changed.</EmptyState>
    </div>
  );
}
