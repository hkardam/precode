import { projectRoleLabels, statusLabels, taskStatusSchema, type Project } from '@cadence/contracts';
import { Badge, Button, Chip } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { FirstProject } from './FirstProject.tsx';
import { NewProjectDialog } from './NewProjectDialog.tsx';

export function ProjectsPage() {
  const projects = useQuery(queries.projects());
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <title>Projects · Cadence</title>
      <div className="pc-pagehead">
        <h1>Projects</h1>
        <span className="pc-spacer" />
        <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
          New project
        </Button>
      </div>
      <Loaded query={projects}>
        {(list) =>
          list.length ? (
            <div className="proj-grid">
              {list.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          ) : (
            <FirstProject />
          )
        }
      </Loaded>
      {isCreating && <NewProjectDialog onClose={() => setIsCreating(false)} />}
    </>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const counts = taskStatusSchema.options.map((status) => ({ status, total: project.taskCounts[status] ?? 0 }));
  const total = counts.reduce((sum, count) => sum + count.total, 0);
  const done = project.taskCounts.done ?? 0;
  const breakdown = counts
    .filter((count) => count.total)
    .map((count) => `${count.total} ${statusLabels[count.status].toLowerCase()}`)
    .join(', ');
  return (
    <article className="pc-card proj">
      <div>
        <div className="pc-row-flex">
          <h2 className="pc-card__title">
            <Link className="cover-link" to={`/projects/${project.id}`}>
              {project.name}
            </Link>
          </h2>
          <span className="pc-spacer" />
          <Badge>{projectRoleLabels[project.role]}</Badge>
        </div>
        {project.client && <div className="small pc-muted">{project.client}</div>}
      </div>
      {project.description && <p className="pc-muted">{project.description}</p>}
      <div className="proj__foot">
        <div className="bar" role="img" aria-label={breakdown || 'No tasks'}>
          {counts
            .filter((count) => count.total)
            .map((count) => (
              <span key={count.status} className={`bar__${count.status}`} style={{ flexGrow: count.total }} />
            ))}
        </div>
        <div className="small pc-muted">
          {total ? `${plural(total - done, 'open task')} · ${done} done` : 'No tasks yet'}
        </div>
        {project.repos.length > 0 && (
          <div className="chips">
            {project.repos.map((repo) => (
              <Chip key={repo}>{repo}</Chip>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
