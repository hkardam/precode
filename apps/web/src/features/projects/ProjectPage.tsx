import { projectRoleLabels, type Project } from '@cadence/contracts';
import { Badge, Button, Chip, EmptyState } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { NewTaskDialog } from '../tasks/NewTaskDialog.tsx';
import { InvitesCard } from './InvitesCard.tsx';
import { PeopleCard } from './PeopleCard.tsx';

export function ProjectPage() {
  const { id } = useParams();
  const projects = useQuery(queries.projects());
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === id);
        return project ? (
          <ProjectDetails key={project.id} project={project} />
        ) : (
          <div className="pc-card">
            <title>Project not found · Cadence</title>
            <EmptyState title="Project not found">
              <p>It may have been removed, or you may no longer be part of it.</p>
              <p className="empty__action">
                <Link to="/projects">See your projects</Link>
              </p>
            </EmptyState>
          </div>
        );
      }}
    </Loaded>
  );
}

function ProjectDetails({ project }: { project: Project }) {
  const [isCreating, setIsCreating] = useState(false);
  const total = Object.values(project.taskCounts).reduce((sum, count) => sum + count, 0);
  const open = total - (project.taskCounts.done ?? 0);
  return (
    <>
      <title>{`${project.name} · Cadence`}</title>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link to="/projects">Projects</Link> / {project.name}
      </nav>
      <div className="pc-pagehead">
        <h1>{project.name}</h1>
        <Badge>You are a {projectRoleLabels[project.role].toLowerCase()}</Badge>
        <span className="pc-spacer" />
        <Link className="pc-btn" to={`/tasks?project=${project.id}`}>
          {total ? plural(open, 'open task') : 'Task board'}
        </Link>
        {project.can.createTasks && (
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New task
          </Button>
        )}
        {(project.client || project.description) && (
          <p className="sub">{[project.client, project.description].filter(Boolean).join(' · ')}</p>
        )}
        {project.repos.length > 0 && (
          <div className="chips">
            {project.repos.map((repo) => (
              <Chip key={repo}>{repo}</Chip>
            ))}
          </div>
        )}
      </div>
      <PeopleCard project={project} />
      {project.can.manage && <InvitesCard project={project} />}
      {isCreating && <NewTaskDialog projectId={project.id} onClose={() => setIsCreating(false)} />}
    </>
  );
}
