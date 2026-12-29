import { missingRepos, ruleFileName, withRulePaths, type Project, type RuleKind, type RuleSummary, type RuleTemplate } from '@cadence/contracts';
import { Badge, Button, Dialog, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { FormDialog } from '../../lib/FormDialog.tsx';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import type { ScopeProps } from './Scope.tsx';

/** What a new file starts with. A skill needs its name and description in the front matter. */
function startingText(kind: RuleKind, name: string, description: string): string {
  const title = name.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
  if (kind === 'rule') return `# ${title}\n\n- \n`;
  // JSON strings are valid YAML, whatever was typed.
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${title}\n\n1. \n`;
}

/** One pattern per line. They start at the top of the repository, so a slash in front means nothing. */
const pathsFrom = (form: FormData) => [
  ...new Set(
    String(form.get('paths'))
      .split('\n')
      .map((line) => line.trim().replace(/^(\.?\/)+/, ''))
      .filter(Boolean),
  ),
];

const reposFrom = (form: FormData) => form.getAll('repos').map(String);

function RepoField({ repos = [], projectRepos }: { repos?: readonly string[]; projectRepos: readonly string[] }) {
  const missing = missingRepos({ repos }, projectRepos);
  // The project may write a repo differently by now, with or without its group. The rule keeps its own way.
  const kept = repos.filter((repo) => !projectRepos.includes(repo));
  const choices = [...projectRepos, ...kept];
  if (!choices.length) return null;
  return (
    <fieldset className="field checks-field">
      <legend>Repos (optional)</legend>
      <div className="checks">
        {choices.map((repo) => (
          <label key={repo}>
            <input type="checkbox" name="repos" value={repo} defaultChecked={repos.includes(repo)} />
            <span className="pc-mono small">{repo}</span>
            {missing.includes(repo) && <span className="small pc-muted">removed from the project</span>}
          </label>
        ))}
      </div>
      <span className="hint">Without any, it is for all repos.</span>
    </fieldset>
  );
}

const PathsField = ({ paths = [] }: { paths?: readonly string[] }) => (
  <Field label="Files (optional)" hint="One pattern per line. Leave it empty for all files.">
    <textarea
      className="pc-textarea"
      name="paths"
      maxLength={2000}
      spellCheck={false}
      defaultValue={paths.join('\n')}
      placeholder={'server/**\n**/*.test.ts'}
    />
  </Field>
);

export function ScopeDialog({
  repos,
  paths,
  projectRepos,
  onChange,
  onClose,
}: ScopeProps & {
  onChange: (scope: { repos: string[]; paths: string[] }) => void;
  onClose: () => void;
}) {
  return (
    <FormDialog
      title="Change scope"
      action="Change scope"
      onClose={onClose}
      onSubmit={async (form) => onChange({ repos: reposFrom(form), paths: pathsFrom(form) })}
    >
      <RepoField repos={repos} projectRepos={projectRepos} />
      <PathsField paths={paths} />
      <p className="small pc-muted">Save the file afterwards to keep this.</p>
    </FormDialog>
  );
}

export function NewRuleDialog({ project, kind, onClose }: { project: Project; kind: RuleKind; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const projectId = project.id;
  return (
    <FormDialog
      title={kind === 'rule' ? 'New rule' : 'New skill'}
      action={kind === 'rule' ? 'Create rule' : 'Create skill'}
      onClose={onClose}
      onSettled={() => client.invalidateQueries({ queryKey: queries.rules(projectId).queryKey })}
      onSubmit={async (form) => {
        const name = String(form.get('name')).trim().toLowerCase().replace(/\s+/g, '-');
        const text = startingText(kind, name, String(form.get('description') ?? '').trim());
        const content = withRulePaths(text, pathsFrom(form));
        const rule = await api.createRule(projectId, { kind, name, content, repos: reposFrom(form) });
        client.setQueryData(queries.rule(projectId, rule.id).queryKey, rule);
        void navigate(`/projects/${projectId}/cadence/rules/${rule.id}`);
      }}
    >
      <Field label="Name" hint="Letters, digits and dashes. It becomes the name of the file, and can’t be changed later.">
        <input
          className="pc-input"
          name="name"
          required
          maxLength={64}
          autoFocus
          autoComplete="off"
          placeholder={kind === 'rule' ? 'code-style' : 'add-api-endpoint'}
        />
      </Field>
      {kind === 'skill' && (
        <Field label="Description" hint="What it does, and when to use it.">
          <textarea
            className="pc-textarea"
            name="description"
            required
            maxLength={1000}
            placeholder="Adds an endpoint to the API. Use when a feature needs a new route."
          />
        </Field>
      )}
      <RepoField projectRepos={project.repos} />
      <PathsField />
    </FormDialog>
  );
}

export function DeleteRuleDialog({
  projectId,
  rule,
  onDeleted,
  onClose,
}: {
  projectId: string;
  rule: RuleSummary;
  onDeleted?: () => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  return (
    <FormDialog
      title={`Delete ${ruleFileName(rule)}?`}
      action={`Delete ${rule.kind}`}
      isDangerous
      onClose={onClose}
      onSettled={() => client.invalidateQueries({ queryKey: queries.rules(projectId).queryKey })}
      onSubmit={async () => {
        await api.deleteRule(projectId, rule.id);
        showToast(`Deleted ${ruleFileName(rule)}.`);
        onDeleted?.();
      }}
    >
      <p>This deletes it for everyone in the project. Templates that have a copy keep it. It can’t be undone.</p>
    </FormDialog>
  );
}

export function SaveTemplateDialog({
  projectId,
  defaultName,
  count,
  onClose,
}: {
  projectId: string;
  defaultName: string;
  count: number;
  onClose: () => void;
}) {
  const client = useQueryClient();
  return (
    <FormDialog
      title="Save as template"
      action="Save template"
      onClose={onClose}
      onSettled={() => client.invalidateQueries({ queryKey: queries.ruleTemplates().queryKey })}
      onSubmit={async (form) => {
        const template = await api.createRuleTemplate({
          projectId,
          name: String(form.get('name')),
          description: String(form.get('description')),
        });
        showToast(`Saved the template ${template.name}.`);
      }}
    >
      <p>
        Copies the {plural(count, 'file')} of this project, so you can use them in others. Only you see your templates, and
        later changes here don’t reach them. Repos are left out, because other projects have others.
      </p>
      <Field label="Name">
        <input className="pc-input" name="name" required maxLength={80} autoFocus autoComplete="off" defaultValue={defaultName} />
      </Field>
      <Field label="Description (optional)">
        <textarea className="pc-textarea" name="description" maxLength={300} />
      </Field>
    </FormDialog>
  );
}

export function TemplatesDialog({
  project,
  canApply,
  onClose,
}: {
  project: Project;
  canApply: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const projectId = project.id;
  const templates = useQuery(queries.ruleTemplates());
  /** The template whose files are being given their repos. */
  const [choosing, setChoosing] = useState<RuleTemplate | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const apply = useMutation({
    mutationFn: ({ template, form }: { template: RuleTemplate; form?: FormData }) =>
      api.applyRuleTemplate(projectId, {
        templateId: template.id,
        repos: template.files.flatMap((file) => {
          const repo = form?.get(ruleFileName(file));
          return repo ? [{ ...file, repos: [String(repo)] }] : [];
        }),
      }),
    onSuccess: ({ added, skipped }) => {
      const kept = skipped.length ? ` Kept yours: ${skipped.map(ruleFileName).join(', ')}.` : '';
      showToast(added.length ? `Added ${plural(added.length, 'file')}.${kept}` : 'This project already has all of these files.');
      onClose();
    },
    onSettled: () => client.invalidateQueries({ queryKey: queries.rules(projectId).queryKey }),
  });
  const remove = useMutation({
    mutationFn: (template: RuleTemplate) => api.deleteRuleTemplate(template.id),
    onSuccess: () => setDeleting(null),
    onSettled: () => client.invalidateQueries({ queryKey: queries.ruleTemplates().queryKey }),
  });
  const isBusy = apply.isPending || remove.isPending;
  const error = apply.error ?? remove.error;

  if (choosing) {
    return (
      <Dialog
        key="repos"
        title={`Use ${choosing.name}`}
        onClose={onClose}
        actions={
          <>
            {apply.error && (
              <p className="form-error" role="alert">
                {messageOf(apply.error)}
              </p>
            )}
            <span className="pc-spacer" />
            <Button
              variant="ghost"
              disabled={isBusy}
              onClick={() => {
                apply.reset();
                setChoosing(null);
              }}
            >
              Back
            </Button>
            <Button type="submit" form="template-form" variant="primary" disabled={isBusy}>
              Add files
            </Button>
          </>
        }
      >
        <form
          id="template-form"
          className="stack-sm"
          onSubmit={(event) => {
            event.preventDefault();
            apply.mutate({ template: choosing, form: new FormData(event.currentTarget) });
          }}
        >
          <p>Which repo is each file for? You can change this later, also to several repos.</p>
          <ul className="rule-repos">
            {choosing.files.map((file) => (
              <li key={ruleFileName(file)}>
                <label>
                  <span className="pc-mono small">{ruleFileName(file)}</span>
                  <select className="pc-input" name={ruleFileName(file)} defaultValue="">
                    <option value="">All repos</option>
                    {project.repos.map((repo) => (
                      <option key={repo}>{repo}</option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </form>
      </Dialog>
    );
  }

  return (
    <Dialog
      key="list"
      title="Templates"
      onClose={onClose}
      actions={
        <>
          {error && (
            <p className="form-error" role="alert">
              {messageOf(error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="stack-sm">
        <p>
          {canApply
            ? 'A template adds its files to this project. Files you already have stay as they are.'
            : 'Only maintainers can add a template to this project.'}
        </p>
        <Loaded query={templates}>
          {(list) => (
            <ul className="rule-templates">
              {list.map((template) => (
                <li key={template.id} className="rule-template">
                  <div className="pc-row-flex">
                    <span className="body-strong">{template.name}</span>
                    {template.isBuiltIn && <Badge>Sample</Badge>}
                  </div>
                  {template.description && <p className="small pc-muted">{template.description}</p>}
                  <details className="small">
                    <summary>{plural(template.files.length, 'file')}</summary>
                    <ul>
                      {template.files.map((file) => (
                        <li key={ruleFileName(file)}>{ruleFileName(file)}</li>
                      ))}
                    </ul>
                  </details>
                  <div className="pc-row-flex">
                    {deleting === template.id ? (
                      <>
                        <span className="small">Delete this template for good?</span>
                        <Button size="sm" variant="danger" disabled={isBusy} onClick={() => remove.mutate(template)}>
                          Delete
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>
                          Keep
                        </Button>
                      </>
                    ) : (
                      <>
                        {canApply && (
                          <Button
                            size="sm"
                            variant="primary"
                            aria-label={`Use ${template.name}`}
                            disabled={isBusy}
                            onClick={() => (project.repos.length > 1 ? setChoosing(template) : apply.mutate({ template }))}
                          >
                            Use template
                          </Button>
                        )}
                        {!template.isBuiltIn && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="trash"
                            aria-label={`Delete ${template.name}`}
                            disabled={isBusy}
                            onClick={() => setDeleting(template.id)}
                          />
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}
