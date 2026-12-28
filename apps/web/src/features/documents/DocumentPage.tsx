import { documentTypeLabels, type DocumentDetail } from '@cadence/contracts';
import { Badge, Button, Dialog, Icon, Menu, Segmented, type MenuItem } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { useProject } from '../projects/useProject.ts';
import { DeleteDocumentDialog, MoveDocumentDialog } from './dialogs.tsx';
import { download } from './files.ts';
import { formatJson } from './format-json.ts';
import { History } from './History.tsx';
import { hasPreview, Preview } from './Preview.tsx';
import { folderPath } from './tree.ts';
import { isConflict, storeDocument } from './useDocumentChange.ts';

// The editor is large, so it is only loaded with the first document.
const TextEditor = lazy(() => import('./TextEditor.tsx'));
const Compare = lazy(() => import('./TextEditor.tsx').then((module) => ({ default: module.Compare })));

export function DocumentPage() {
  const project = useProject();
  const { documentId = '' } = useParams();
  const document = useQuery(queries.document(project.id, documentId));
  return (
    <Loaded query={document}>
      {(loaded) => (
        <>
          <title>{`${loaded.name} · ${project.name} · Cadence`}</title>
          <OpenDocument key={loaded.id} projectId={project.id} document={loaded} />
        </>
      )}
    </Loaded>
  );
}

type View = 'edit' | 'split' | 'preview' | 'history';

function OpenDocument({ projectId, document }: { projectId: string; document: DocumentDetail }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const tree = useQuery(queries.documents(projectId));
  const canEdit = document.can.edit;
  const canPreview = hasPreview(document);
  const listAddress = `/projects/${projectId}/cadence/documents`;

  /** What the text on screen started from. The server may have a newer version by now. */
  const [base, setBase] = useState({ version: document.version, content: document.content });
  const [text, setText] = useState(document.content);
  /** Goes up to start the editor over with the current text. */
  const [round, setRound] = useState(0);
  const [chosenView, setView] = useState<View>(canPreview ? (canEdit ? 'split' : 'preview') : 'edit');
  const [theirs, setTheirs] = useState<DocumentDetail | null>(null);
  const [asking, setAsking] = useState<'move' | 'delete' | null>(null);
  const isGone = useRef(false);

  const isChanged = text !== base.content;
  // Renaming can take the preview away.
  const view = !canPreview && (chosenView === 'split' || chosenView === 'preview') ? 'edit' : chosenView;

  function startOver(from: { version: number; content: string }, next = from.content) {
    setBase({ version: from.version, content: from.content });
    setText(next);
    setRound((count) => count + 1);
  }

  // Someone else saved, and there is nothing here that could be lost.
  if (!isChanged && document.version > base.version) startOver(document);

  const save = useMutation({
    mutationFn: ({ version, content }: { version: number; content: string }) =>
      api.saveDocument(projectId, document.id, { version, content }),
    onSuccess: (saved) => {
      setBase({ version: saved.version, content: saved.content });
      storeDocument(client, projectId, saved);
    },
    onError: async (error) => {
      if (!isConflict(error, 'stale_version')) return showToast(messageOf(error), 'error');
      try {
        setTheirs(await api.document(projectId, document.id));
      } catch (failed) {
        showToast(messageOf(failed), 'error');
      }
    },
  });

  function saveText() {
    if (canEdit && isChanged && !save.isPending && !theirs) save.mutate({ version: base.version, content: text });
  }

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isChanged && !isGone.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isChanged]);

  function format() {
    try {
      const formatted = formatJson(text);
      setText(formatted);
      setRound((count) => count + 1);
    } catch {
      showToast('Fix the errors in the JSON first.', 'error');
    }
  }

  const items: MenuItem[] = [
    { label: 'Download', icon: 'download', onSelect: () => download({ name: document.name, content: base.content }) },
    ...(canEdit ? [{ label: 'Rename or move', icon: 'edit' as const, onSelect: () => setAsking('move') }] : []),
    ...(document.can.delete
      ? [{ label: 'Delete', icon: 'trash' as const, danger: true, onSelect: () => setAsking('delete') }]
      : []),
  ];
  const path = folderPath(tree.data?.folders ?? [], document.folderId);

  return (
    <section className="pc-card doc" aria-labelledby="document-title">
      <div className="pc-card__head doc__head">
        <div className="doc__names">
          <nav className="crumb" aria-label="Folders">
            <Link to={listAddress}>Documents</Link>
            {path.map((folder) => (
              <span key={folder.id}>
                / <Link to={`${listAddress}?folder=${folder.id}`}>{folder.name}</Link>
              </span>
            ))}
          </nav>
          <div className="pc-row-flex">
            <h2 className="pc-card__title doc__title" id="document-title">
              {document.name}
            </h2>
            <Badge>{documentTypeLabels[document.type]}</Badge>
          </div>
        </div>
        <span className="pc-spacer" />
        <span className="small pc-muted" role="status">
          {isChanged ? 'Not saved yet' : `Saved ${timeAgo(document.updatedAt)} by ${document.updatedBy.name}`}
        </span>
        {canPreview && !theirs && (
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
        {document.type === 'json' && canEdit && view === 'edit' && (
          <Button size="sm" onClick={format}>
            Format
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          icon="history"
          aria-pressed={view === 'history'}
          disabled={!!theirs}
          onClick={() => setView(view === 'history' ? 'edit' : 'history')}
        >
          History
        </Button>
        {canEdit && (
          <Button size="sm" variant="primary" disabled={!isChanged || save.isPending || !!theirs} onClick={saveText}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        )}
        <Menu
          label={`Actions for ${document.name}`}
          trigger={<Icon name="more" />}
          triggerClassName="pc-btn pc-btn--ghost pc-btn--sm icon-btn"
          items={items}
        />
      </div>

      <Suspense fallback={<p className="doc__loading pc-muted">Loading…</p>}>
        {theirs ? (
          <>
            <div className="notice doc__conflict" role="alert">
              <span>
                {theirs.updatedBy.name} saved this document while you were editing. Copy over what you want to keep from
                the left, then save.
              </span>
              <span className="pc-spacer" />
              <Button
                size="sm"
                onClick={() => {
                  startOver(theirs);
                  storeDocument(client, projectId, theirs);
                  setTheirs(null);
                }}
              >
                Discard mine
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={save.isPending}
                onClick={() => {
                  startOver(theirs, text);
                  setTheirs(null);
                  save.mutate({ version: theirs.version, content: text });
                }}
              >
                Save the right side
              </Button>
            </div>
            <Compare
              key={theirs.version}
              type={document.type}
              before={{ label: `Saved by ${theirs.updatedBy.name}`, text: theirs.content }}
              after={{ label: 'Yours', text }}
              onChange={setText}
            />
          </>
        ) : view === 'history' ? (
          <History
            projectId={projectId}
            document={document}
            current={{ label: isChanged ? 'Your text, not saved yet' : 'Now', text }}
            onRestore={(content) => {
              setText(content);
              setRound((count) => count + 1);
              setView(canPreview ? 'split' : 'edit');
              showToast('Put back in the editor. Save to keep it.');
            }}
          />
        ) : (
          <div className={`doc__body doc__body--${view}`}>
            {view !== 'preview' && (
              <TextEditor
                key={round}
                type={document.type}
                label={document.name}
                initialText={text}
                isReadOnly={!canEdit}
                onChange={setText}
                onSave={saveText}
              />
            )}
            {view !== 'edit' && <Preview projectId={projectId} document={document} text={text} />}
          </div>
        )}
      </Suspense>

      {asking === 'move' && (
        <MoveDocumentDialog
          projectId={projectId}
          document={document}
          folders={tree.data?.folders ?? []}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === 'delete' && (
        <DeleteDocumentDialog
          projectId={projectId}
          document={document}
          onClose={() => setAsking(null)}
          onDeleted={() => {
            isGone.current = true;
            void navigate(document.folderId ? `${listAddress}?folder=${document.folderId}` : listAddress, { replace: true });
          }}
        />
      )}
      {blocker.state === 'blocked' && (
        <Dialog
          title="Leave without saving?"
          onClose={() => blocker.reset()}
          actions={
            <>
              <span className="pc-spacer" />
              <Button variant="ghost" onClick={() => blocker.reset()}>
                Stay
              </Button>
              <Button variant="danger" onClick={() => blocker.proceed()}>
                Leave
              </Button>
            </>
          }
        >
          <p>What you changed in {document.name} will be lost.</p>
        </Dialog>
      )}
    </section>
  );
}
