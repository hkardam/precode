import { Button, EmptyState } from '@cadence/ui';
import { useState } from 'react';
import { NewProjectDialog } from './NewProjectDialog.tsx';

/** What someone sees until they belong to a project. */
export function FirstProject() {
  const [isCreating, setIsCreating] = useState(false);
  return (
    <div className="pc-card">
      <EmptyState title="Start your first project">
        <p>You will be its maintainer: you add people and decide what each of them can do.</p>
        <p>To join someone else’s project, ask them for an invitation link.</p>
        <p className="empty__action">
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New project
          </Button>
        </p>
      </EmptyState>
      {isCreating && <NewProjectDialog onClose={() => setIsCreating(false)} />}
    </div>
  );
}
