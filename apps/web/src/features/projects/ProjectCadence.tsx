import { Icon } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { CadenceOptionsCard } from './CadenceOptionsCard.tsx';
import { PromptsCard } from './PromptsCard.tsx';
import { useProject } from './useProject.ts';

export function ProjectCadence() {
  const project = useProject();
  const tree = useQuery(queries.documents(project.id));
  const rules = useQuery(queries.rules(project.id));
  return (
    <>
      <title>{`Cadence · ${project.name} · Cadence`}</title>
      <CadenceOptionsCard project={project} />
      <section className="pc-card" aria-labelledby="cadence-title">
        <div className="pc-card__head">
          <h2 className="pc-card__title" id="cadence-title">
            Knowledge
          </h2>
        </div>
        <ul className="pc-list">
          <li>
            <Link className="pc-list__row doc-row__link" to="documents">
              <Icon name="document" />
              <div className="pc-list__main">
                <div className="body-strong">Documents</div>
                <div className="small pc-muted">Keep the project’s specs, decisions and notes next to its issues.</div>
              </div>
              {tree.data && <span className="small pc-muted">{plural(tree.data.documents.length, 'document')}</span>}
            </Link>
          </li>
          <li>
            <Link className="pc-list__row doc-row__link" to="rules">
              <Icon name="code" />
              <div className="pc-list__main">
                <div className="body-strong">Coding rules</div>
                <div className="small pc-muted">Set the rules and skills for writing code, or start from a template.</div>
              </div>
              {rules.data && <span className="small pc-muted">{plural(rules.data.files.length, 'file')}</span>}
            </Link>
          </li>
        </ul>
      </section>
      {project.can.manage && <PromptsCard project={project} />}
    </>
  );
}
