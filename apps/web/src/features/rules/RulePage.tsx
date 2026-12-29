import { missingRepos, ruleFileName, rulePaths, withRulePaths, type Project, type RuleDetail } from '@cadence/contracts';
import { Badge, Button, Icon, Menu, Segmented, type MenuItem } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { LeaveGuard } from '../../lib/LeaveGuard.tsx';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { download } from '../documents/files.ts';
import { MarkdownPreview } from '../documents/Preview.tsx';
import { isConflict } from '../documents/useDocumentChange.ts';
import { useProject } from '../projects/useProject.ts';
import { ScopeChips } from './Scope.tsx';
import { DeleteRuleDialog, ScopeDialog } from './dialogs.tsx';

// The editor is large, so it is only loaded with the first file.
const TextEditor = lazy(() => import('../documents/TextEditor.tsx'));
const Compare = lazy(() => import('../documents/TextEditor.tsx').then((module) => ({ default: module.Compare })));

export function RulePage() {
  const project = useProject();
  const { ruleId = '' } = useParams();
  const rule = useQuery(queries.rule(project.id, ruleId));
  return (
    <Loaded query={rule}>
      {(loaded) => (
        <>
          <title>{`${ruleFileName(loaded)} · ${project.name} · Cadence`}</title>
          <OpenRule key={loaded.id} project={project} rule={loaded} />
        </>
      )}
    </Loaded>
  );
}

type View = 'edit' | 'split' | 'preview';

type Draft = Pick<RuleDetail, 'content' | 'repos'>;

const isSameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item) => b.includes(item));

function OpenRule({ project, rule }: { project: Project; rule: RuleDetail }) {
  const projectId = project.id;
  const client = useQueryClient();
  const navigate = useNavigate();
  const fileName = ruleFileName(rule);
  const canEdit = rule.can.edit;
  const listAddress = `/projects/${projectId}/cadence/rules`;

  /** What the text on screen started from. The server may have a newer version by now. */
  const [base, setBase] = useState<Draft & { version: number }>(rule);
  const [text, setText] = useState(rule.content);
  const [repos, setRepos] = useState(rule.repos);
  /** Goes up to start the editor over with the current text. */
  const [round, setRound] = useState(0);
  const [view, setView] = useState<View>(canEdit ? 'split' : 'preview');
  const [theirs, setTheirs] = useState<RuleDetail | null>(null);
  const [asking, setAsking] = useState<'scope' | 'delete' | null>(null);
  const isGone = useRef(false);
  const isChanged = text !== base.content || !isSameSet(repos, base.repos);
  const paths = rulePaths(text);
  const missing = missingRepos({ repos }, project.repos);

  function startOver(from: RuleDetail, next: Draft = from) {
    setBase(from);
    setText(next.content);
    setRepos(next.repos);
    setRound((count) => count + 1);
  }

  // Someone else saved, and there is nothing here that could be lost.
  if (!isChanged && rule.version > base.version) startOver(rule);

  function store(saved: RuleDetail) {
    client.setQueryData(queries.rule(projectId, saved.id).queryKey, saved);
    void client.invalidateQueries({ queryKey: queries.rules(projectId).queryKey });
  }

  const save = useMutation({
    mutationFn: (input: Draft & { version: number }) => api.saveRule(projectId, rule.id, input),
    onSuccess: (saved) => {
      setBase(saved);
      store(saved);
    },
    onError: async (error) => {
      if (!isConflict(error, 'stale_version')) return showToast(messageOf(error), 'error');
      try {
        setTheirs(await api.rule(projectId, rule.id));
      } catch (failed) {
        showToast(messageOf(failed), 'error');
      }
    },
  });

  function saveText() {
    if (canEdit && isChanged && !save.isPending && !theirs) save.mutate({ version: base.version, content: text, repos });
  }

  const items: MenuItem[] = [
    {
      label: 'Download',
      icon: 'download',
      onSelect: () => download({ name: rule.kind === 'skill' ? 'SKILL.md' : fileName, content: base.content }),
    },
    ...(canEdit ? [{ label: 'Delete', icon: 'trash' as const, danger: true, onSelect: () => setAsking('delete') }] : []),
  ];

  return (
    <section className="pc-card doc" aria-labelledby="rule-title">
      <div className="pc-card__head doc__head">
        <div className="doc__names">
          <nav className="crumb" aria-label="Section">
            <Link to={listAddress}>Coding rules</Link>
          </nav>
          <div className="pc-row-flex">
            <h2 className="pc-card__title doc__title" id="rule-title">
              {fileName}
            </h2>
            <Badge>{rule.kind === 'rule' ? 'Rule' : 'Skill'}</Badge>
          </div>
        </div>
        <span className="pc-spacer" />
        <span className="small pc-muted" role="status">
          {isChanged ? 'Not saved yet' : `Saved ${timeAgo(rule.updatedAt)} by ${rule.updatedBy.name}`}
        </span>
        {!theirs && (
          <Segmented<View>
            label="View"
            value={view}
            options={[
              { value: 'edit', label: canEdit ? 'Edit' : 'Source' },
              { value: 'split', label: 'Split' },
              { value: 'preview', label: 'Preview' },
            ]}
            onChange={setView}
          />
        )}
        {canEdit && (
          <Button size="sm" variant="primary" disabled={!isChanged || save.isPending || !!theirs} onClick={saveText}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        )}
        <Menu
          label={`Actions for ${fileName}`}
          trigger={<Icon name="more" />}
          triggerClassName="pc-btn pc-btn--ghost pc-btn--sm icon-btn"
          items={items}
        />
      </div>

      <div className="rule-scope small">
        <span className="pc-muted">Scope</span>
        {!repos.length && <span>{paths.length ? 'All repos' : 'All repos and files'}</span>}
        <ScopeChips repos={repos} paths={paths} projectRepos={project.repos} />
        {repos.length > 0 && !paths.length && <span>All files</span>}
        {canEdit && !theirs && (
          <Button size="sm" variant="ghost" icon="edit" onClick={() => setAsking('scope')}>
            Change scope
          </Button>
        )}
      </div>

      {missing.length > 0 && (
        <p className="notice rules__note" role="status">
          This project no longer has {missing.join(', ')}, so this {rule.kind} doesn’t apply there anymore.
          {canEdit && ' Change the scope to choose other repos.'}
        </p>
      )}

      <Suspense fallback={<p className="doc__loading pc-muted">Loading…</p>}>
        {theirs ? (
          <>
            <div className="notice doc__conflict" role="alert">
              <span>
                {theirs.updatedBy.name} saved this {rule.kind} while you were editing. Copy over what you want to keep from
                the left, then save.
                {!isSameSet(theirs.repos, repos) &&
                  ` The repos differ too. Theirs: ${theirs.repos.join(', ') || 'all'}. Yours: ${repos.join(', ') || 'all'}.`}
              </span>
              <span className="pc-spacer" />
              <Button
                size="sm"
                onClick={() => {
                  startOver(theirs);
                  store(theirs);
                  setTheirs(null);
                }}
              >
                Discard mine
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  startOver(theirs, { content: text, repos });
                  setTheirs(null);
                  save.mutate({ version: theirs.version, content: text, repos });
                }}
              >
                Save the right side
              </Button>
            </div>
            <Compare
              key={theirs.version}
              type="md"
              before={{ label: `Saved by ${theirs.updatedBy.name}`, text: theirs.content }}
              after={{ label: 'Yours', text }}
              onChange={setText}
            />
          </>
        ) : (
          <div className={`doc__body doc__body--${view}`}>
            {view !== 'preview' && (
              <TextEditor
                key={round}
                type="md"
                label={fileName}
                initialText={text}
                isReadOnly={!canEdit}
                onChange={setText}
                onSave={saveText}
              />
            )}
            {view !== 'edit' && <MarkdownPreview text={text} />}
          </div>
        )}
      </Suspense>

      {asking === 'scope' && (
        <ScopeDialog
          repos={repos}
          paths={paths}
          projectRepos={project.repos}
          onClose={() => setAsking(null)}
          onChange={(next) => {
            setRepos(next.repos);
            // Only when it differs, so that a list written another way stays as it is.
            if (next.paths.join('\n') !== paths.join('\n')) setText(withRulePaths(text, next.paths));
            setRound((count) => count + 1);
          }}
        />
      )}
      {asking === 'delete' && (
        <DeleteRuleDialog
          projectId={projectId}
          rule={rule}
          onClose={() => setAsking(null)}
          onDeleted={() => {
            isGone.current = true;
            void navigate(listAddress, { replace: true });
          }}
        />
      )}
      <LeaveGuard name={fileName} isChanged={isChanged} isGone={isGone} />
    </section>
  );
}
