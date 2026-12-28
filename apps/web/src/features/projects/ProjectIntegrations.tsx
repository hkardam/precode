import type { Integrations, Project } from '@cadence/contracts';
import { useQuery } from '@tanstack/react-query';
import { queries } from '../../lib/api.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { BotCard } from '../integrations/BotCard.tsx';
import { CalendarCard } from '../integrations/CalendarCard.tsx';
import { ChannelsCard } from '../integrations/ChannelsCard.tsx';
import { TrackersCard } from '../integrations/TrackersCard.tsx';
import { MaintainersOnly } from './MaintainersOnly.tsx';
import { useProject } from './useProject.ts';

export interface IntegrationCardProps {
  project: Project;
  integrations: Integrations;
}

export function ProjectIntegrations() {
  const project = useProject();
  return (
    <MaintainersOnly>
      <title>{`Integrations · ${project.name} · Cadence`}</title>
      <Cards project={project} />
    </MaintainersOnly>
  );
}

function Cards({ project }: { project: Project }) {
  const integrations = useQuery(queries.integrations(project.id));
  return (
    <Loaded query={integrations}>
      {(data) => (
        <>
          <ChannelsCard project={project} integrations={data} />
          <BotCard project={project} integrations={data} />
          <CalendarCard project={project} integrations={data} />
          <TrackersCard project={project} integrations={data} />
        </>
      )}
    </Loaded>
  );
}
