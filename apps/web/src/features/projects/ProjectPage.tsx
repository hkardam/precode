import { projectRoleLabels, type Project } from '@cadence/contracts';
import { Badge, Button, EmptyState } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { NewTaskDialog } from '../tasks/NewTaskDialog.tsx';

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
  const { pathname } = useLocation();
  const tabBar = useRef<HTMLElement>(null);
  // On a phone the bar scrolls, and the open tab may be out of sight.
  useEffect(() => {
    const bar = tabBar.current;
    const open = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar && open) bar.scrollLeft = open.offsetLeft - bar.offsetLeft - (bar.clientWidth - open.offsetWidth) / 2;
  }, [pathname]);
  const total = Object.values(project.taskCounts).reduce((sum, count) => sum + count, 0);
  const open = total - (project.taskCounts.done ?? 0);
  const tabs = [
    { to: '', label: 'Overview' },
    { to: 'issues', label: 'Issues', count: open },
    { to: 'boards', label: 'Whiteboards' },
    { to: 'activity', label: 'Activity' },
    { to: 'cadence', label: 'Cadence', mark: '⭐' },
    ...(project.can.manage
      ? [
          { to: 'integrations', label: 'Integrations' },
          { to: 'settings', label: 'Settings' },
        ]
      : []),
  ];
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
        {project.can.createTasks && (
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New task
          </Button>
        )}
      </div>
      <nav ref={tabBar} className="pc-tabs project-tabs" aria-label={project.name}>
        {tabs.map(({ to, label, mark, count }) => (
          <NavLink key={label} to={to} end={!to} className="pc-tab">
            {mark && (
              <span className="project-tabs__mark" aria-hidden="true">
                {mark}
              </span>
            )}
            {label}
            {count ? (
              <span className="pc-count" title={plural(count, 'open task')}>
                {count}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      <Outlet context={project} />
      {isCreating && <NewTaskDialog projectId={project.id} onClose={() => setIsCreating(false)} />}
    </>
  );
}
