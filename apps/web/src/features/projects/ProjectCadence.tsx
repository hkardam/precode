import { Badge } from '@cadence/ui';
import { useProject } from './useProject.ts';

const planned = [
  ['Documents', 'Keep the project’s specs, decisions and notes next to its issues.'],
  ['Cadence system', 'Turn the solution and approval steps on or off for this project.'],
  ['Tags', 'Choose the tags people can put on issues and documents.'],
] as const;

/** Only says what is coming. How these work is still to be decided. */
export function ProjectCadence() {
  const project = useProject();
  return (
    <>
      <title>{`Cadence · ${project.name} · Cadence`}</title>
      <section className="pc-card" aria-labelledby="planned-title">
        <div className="pc-card__head">
          <h2 className="pc-card__title" id="planned-title">
            Planned for this tab
          </h2>
        </div>
        <ul className="pc-list">
          {planned.map(([title, description]) => (
            <li key={title} className="pc-list__row person">
              <div className="pc-list__main">
                <div className="body-strong">{title}</div>
                <div className="small pc-muted">{description}</div>
              </div>
              <Badge>Planned</Badge>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
