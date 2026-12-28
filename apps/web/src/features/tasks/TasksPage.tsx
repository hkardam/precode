import { Button } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { FirstProject } from '../projects/FirstProject.tsx';
import { NewTaskDialog } from './NewTaskDialog.tsx';
import { TaskBrowser } from './TaskBrowser.tsx';

export function TasksPage() {
  const projects = useQuery(queries.projects());
  const [params] = useSearchParams();
  const [isCreating, setIsCreating] = useState(false);

  return (
    <>
      <title>Tasks · Cadence</title>
      <div className="pc-pagehead">
        <h1>Tasks</h1>
        <span className="pc-spacer" />
        {projects.data?.some((project) => project.can.createTasks) && (
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New task
          </Button>
        )}
        <p className="sub">
          Create a task, the assignee answers with a solution, and a reviewer approves it for people and coding agents to
          build.
        </p>
      </div>
      {projects.data?.length === 0 ? <FirstProject /> : <TaskBrowser />}
      {isCreating && (
        <NewTaskDialog projectId={params.get('project') ?? undefined} onClose={() => setIsCreating(false)} />
      )}
    </>
  );
}
