import { isForRepo, ruleFileName, type Project, type RuleKind, type RuleSet } from '@cadence/contracts';
import { Button, EmptyState, Icon } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { queries } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { useProject } from '../projects/useProject.ts';
import { ScopeChips } from './Scope.tsx';
import { NewRuleDialog, SaveTemplateDialog, TemplatesDialog } from './dialogs.tsx';

export function RulesPage() {
  const project = useProject();
  const rules = useQuery(queries.rules(project.id));
  return (
    <>
      <title>{`Coding rules · ${project.name} · Cadence`}</title>
      <Loaded query={rules}>{(loaded) => <Rules project={project} rules={loaded} />}</Loaded>
    </>
  );
}

const kinds: { kind: RuleKind; title: string; about: string; add: string; empty: string }[] = [
  {
    kind: 'rule',
    title: 'Rules',
    about: 'What code has to keep to, everywhere or only in the files of its scope.',
    add: 'New rule',
    empty: 'No rules yet.',
  },
  {
    kind: 'skill',
    title: 'Skills',
    about: 'Step-by-step guides for one kind of work.',
    add: 'New skill',
    empty: 'No skills yet.',
  },
];

function Rules({ project, rules: { files, can } }: { project: Project; rules: RuleSet }) {
  const [asking, setAsking] = useState<RuleKind | 'save' | 'templates' | null>(null);
  const [chosenRepo, setRepo] = useState('');
  // The chosen one may have been removed from the project since.
  const repo = project.repos.includes(chosenRepo) ? chosenRepo : '';
  const shown = repo ? files.filter((file) => isForRepo(file, repo)) : files;
  const close = () => setAsking(null);
  return (
    <section className="pc-card" aria-labelledby="rules-title">
      <div className="pc-card__head doc-list__head">
        <h2 className="pc-card__title" id="rules-title">
          Coding rules
        </h2>
        <span className="pc-spacer" />
        {files.length > 0 && project.repos.length > 1 && (
          <select className="pc-input rules__repo" aria-label="Show files for" value={repo} onChange={(event) => setRepo(event.target.value)}>
            <option value="">All repos</option>
            {project.repos.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
        {files.length > 0 && (
          <Button size="sm" variant="ghost" icon="copy" onClick={() => setAsking('save')}>
            Save as template
          </Button>
        )}
        <Button size="sm" icon="folder" onClick={() => setAsking('templates')}>
          Templates
        </Button>
      </div>
      <p className="notice rules__note">
        These files are saved for the project, but Cadence doesn’t follow them yet. Download them to use them in a repository.
      </p>
      {files.length === 0 && (
        <EmptyState title="No coding rules yet">
          {can.edit ? 'Start from a template, or write your own below.' : 'A maintainer of this project can add them.'}
        </EmptyState>
      )}
      {(files.length > 0 || can.edit) &&
        kinds.map(({ kind, title, about, add, empty }) => {
          const ofKind = shown.filter((file) => file.kind === kind);
          return (
            <section key={kind} className="rules__kind" aria-labelledby={`${kind}-title`}>
              <div className="rules__head">
                <div>
                  <h3 className="body-strong" id={`${kind}-title`}>
                    {title}
                  </h3>
                  <p className="small pc-muted">{about}</p>
                </div>
                <span className="pc-spacer" />
                {can.edit && (
                  <Button size="sm" icon="plus" onClick={() => setAsking(kind)}>
                    {add}
                  </Button>
                )}
              </div>
              {ofKind.length ? (
                <ul className="pc-list">
                  {ofKind.map((file) => (
                    <li key={file.id} className="doc-row">
                      <Link className="pc-list__row doc-row__link" to={file.id}>
                        <Icon name={kind === 'rule' ? 'checklist' : 'code'} />
                        <span className="pc-list__main">
                          <span className="pc-list__title doc-row__name">{ruleFileName(file)}</span>
                          {file.description && <span className="small pc-muted rules__about">{file.description}</span>}
                          {file.repos.length + file.paths.length > 0 && (
                            <span className="rules__scope">
                              <span className="visually-hidden">Scope: </span>
                              <ScopeChips repos={file.repos} paths={file.paths} projectRepos={project.repos} />
                            </span>
                          )}
                          <span className="pc-list__meta">
                            {file.updatedBy.name} · {timeAgo(file.updatedAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small pc-muted rules__empty">{repo ? `None for ${repo}.` : empty}</p>
              )}
            </section>
          );
        })}
      {(asking === 'rule' || asking === 'skill') && <NewRuleDialog project={project} kind={asking} onClose={close} />}
      {asking === 'save' && (
        <SaveTemplateDialog
          projectId={project.id}
          defaultName={`${project.name} rules`.slice(0, 80)}
          count={files.length}
          onClose={close}
        />
      )}
      {asking === 'templates' && <TemplatesDialog project={project} canApply={can.edit} onClose={close} />}
    </section>
  );
}
