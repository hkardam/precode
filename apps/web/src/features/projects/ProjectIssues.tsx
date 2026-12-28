import { TaskBrowser } from '../tasks/TaskBrowser.tsx';
import { useProject } from './useProject.ts';

export function ProjectIssues() {
  const project = useProject();
  return (
    <>
      <title>{`Issues · ${project.name} · Cadence`}</title>
      <TaskBrowser projectId={project.id} />
    </>
  );
}
