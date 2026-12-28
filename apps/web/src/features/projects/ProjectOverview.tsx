import { Chip } from '@cadence/ui';
import { InvitesCard } from './InvitesCard.tsx';
import { PeopleCard } from './PeopleCard.tsx';
import { useProject } from './useProject.ts';

export function ProjectOverview() {
  const project = useProject();
  const about = [project.client, project.description].filter(Boolean).join(' · ');
  return (
    <>
      {about && <p className="pc-muted rich">{about}</p>}
      {project.repos.length > 0 && (
        <div className="chips">
          {project.repos.map((repo) => (
            <Chip key={repo}>{repo}</Chip>
          ))}
        </div>
      )}
      <PeopleCard project={project} />
      {project.can.manage && <InvitesCard project={project} />}
    </>
  );
}
