import { documentTypeLabels, type DocumentSummary, type DocumentTree, type Folder } from '@cadence/contracts';
import { Badge, Button, Dialog, EmptyState, Icon, Menu, type MenuItem } from '@cadence/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type DragEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { plural, timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { useProject } from '../projects/useProject.ts';
import {
  DeleteDocumentDialog,
  MoveDocumentDialog,
  NewDocumentDialog,
  NewFolderDialog,
  RenameFolderDialog,
} from './dialogs.tsx';
import { acceptedFiles, download, readFile } from './files.ts';
import { folderPath, itemsIn } from './tree.ts';
import { isConflict, storeDocument, useDocumentChange } from './useDocumentChange.ts';

export function DocumentsPage() {
  const project = useProject();
  const tree = useQuery(queries.documents(project.id));
  return (
    <>
      <title>{`Documents · ${project.name} · Cadence`}</title>
      <Loaded query={tree}>{(loaded) => <FolderView projectId={project.id} tree={loaded} />}</Loaded>
    </>
  );
}

type Asking =
  | { what: 'document' | 'folder' }
  | { what: 'rename'; folder: Folder }
  | { what: 'move' | 'delete'; document: DocumentSummary };

interface Upload {
  name: string;
  text: string;
}

function FolderView({ projectId, tree }: { projectId: string; tree: DocumentTree }) {
  const client = useQueryClient();
  const [search] = useSearchParams();
  const change = useDocumentChange(projectId);
  const picker = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  /** Uploaded files whose name is already used here. */
  const [taken, setTaken] = useState<Upload[]>([]);
  const [isDropping, setIsDropping] = useState(false);

  const path = folderPath(tree.folders, search.get('folder'));
  const folderId = path.at(-1)?.id ?? null;
  const { folders, documents } = itemsIn(tree, folderId);
  const canEdit = tree.can.edit;
  const close = () => setAsking(null);
  const run = (work: () => Promise<void>) =>
    change.mutate(work, { onError: (error) => showToast(messageOf(error), 'error') });

  function upload(files: File[]) {
    if (!files.length) return;
    run(async () => {
      const problems: string[] = [];
      const conflicts: Upload[] = [];
      let added = 0;
      for (const file of files) {
        const read = await readFile(file);
        if ('problem' in read) {
          problems.push(read.problem);
          continue;
        }
        try {
          await api.createDocument(projectId, { name: file.name, folderId, content: read.text });
          added++;
        } catch (error) {
          if (isConflict(error, 'name_taken')) conflicts.push({ name: file.name, text: read.text });
          else problems.push(`${file.name}: ${messageOf(error)}`);
        }
      }
      if (added) showToast(`Uploaded ${plural(added, 'document')}.`);
      if (problems.length) showToast(problems.join(' '), 'error');
      setTaken(conflicts);
    });
  }

  function replace() {
    run(async () => {
      const { documents: latest } = await api.documents(projectId);
      for (const { name, text } of taken) {
        const existing = latest.find(
          (document) => document.folderId === folderId && document.name.toLowerCase() === name.toLowerCase(),
        );
        const saved = existing
          ? await api.saveDocument(projectId, existing.id, { version: existing.version, content: text })
          : await api.createDocument(projectId, { name, folderId, content: text });
        storeDocument(client, projectId, saved);
      }
      showToast(`Replaced ${plural(taken.length, 'document')}.`);
      setTaken([]);
    });
  }

  const hasFiles = (event: DragEvent) => canEdit && event.dataTransfer.types.includes('Files');

  const documentItems = (document: DocumentSummary): MenuItem[] => [
    {
      label: 'Download',
      icon: 'download',
      onSelect: () =>
        run(async () => download(await client.fetchQuery(queries.document(projectId, document.id)))),
    },
    ...(document.can.edit
      ? [{ label: 'Rename or move', icon: 'edit' as const, onSelect: () => setAsking({ what: 'move', document }) }]
      : []),
    ...(document.can.delete
      ? [{ label: 'Delete', icon: 'trash' as const, danger: true, onSelect: () => setAsking({ what: 'delete', document }) }]
      : []),
  ];
  const folderItems = (folder: Folder): MenuItem[] => [
    { label: 'Rename', icon: 'edit', onSelect: () => setAsking({ what: 'rename', folder }) },
    {
      label: 'Delete',
      icon: 'trash',
      danger: true,
      onSelect: () =>
        run(async () => {
          await api.deleteFolder(projectId, folder.id);
          showToast(`Deleted ${folder.name}.`);
        }),
    },
  ];

  return (
    <section
      className={isDropping ? 'pc-card doc-list doc-list--dropping' : 'pc-card doc-list'}
      aria-label="Documents"
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropping(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDropping(false);
        upload([...event.dataTransfer.files]);
      }}
    >
      <div className="pc-card__head doc-list__head">
        <h2 className="pc-card__title doc-path">
          {path.length ? <Link to="?">Documents</Link> : 'Documents'}
          {path.map((folder, index) => (
            <span key={folder.id}>
              {' / '}
              {index < path.length - 1 ? <Link to={`?folder=${folder.id}`}>{folder.name}</Link> : folder.name}
            </span>
          ))}
        </h2>
        <span className="pc-spacer" />
        {canEdit && (
          <>
            <Button size="sm" variant="ghost" icon="folder" onClick={() => setAsking({ what: 'folder' })}>
              New folder
            </Button>
            <Button size="sm" icon="upload" disabled={change.isPending} onClick={() => picker.current?.click()}>
              Upload
            </Button>
            <Button size="sm" variant="primary" icon="plus" onClick={() => setAsking({ what: 'document' })}>
              New document
            </Button>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              accept={acceptedFiles}
              aria-label="Files to upload"
              onChange={(event) => {
                upload([...(event.target.files ?? [])]);
                // So that choosing the same file again counts as a change.
                event.target.value = '';
              }}
            />
          </>
        )}
      </div>
      {folders.length || documents.length ? (
        <ul className="pc-list">
          {folders.map((folder) => (
            <li key={folder.id} className="doc-row">
              <Link className="pc-list__row doc-row__link" to={`?folder=${folder.id}`}>
                <Icon name="folder" />
                <span className="pc-list__main pc-list__title">{folder.name}</span>
              </Link>
              {canEdit && <RowMenu name={folder.name} items={folderItems(folder)} />}
            </li>
          ))}
          {documents.map((document) => (
            <li key={document.id} className="doc-row">
              <Link className="pc-list__row doc-row__link" to={document.id}>
                <Icon name="document" />
                <span className="pc-list__main">
                  <span className="pc-list__title doc-row__name">{document.name}</span>
                  <span className="pc-list__meta">
                    {document.updatedBy.name} · {timeAgo(document.updatedAt)}
                  </span>
                </span>
                <Badge>{documentTypeLabels[document.type]}</Badge>
              </Link>
              <RowMenu name={document.name} items={documentItems(document)} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={path.length ? 'This folder is empty' : 'No documents yet'}>
          {canEdit
            ? 'Create one, or drop files here: text, Markdown, JSON, XML, HTML, CSS and JavaScript, up to 1 MB each.'
            : 'People who work on this project can add them.'}
        </EmptyState>
      )}
      {asking?.what === 'document' && <NewDocumentDialog projectId={projectId} folderId={folderId} onClose={close} />}
      {asking?.what === 'folder' && <NewFolderDialog projectId={projectId} folderId={folderId} onClose={close} />}
      {asking?.what === 'rename' && <RenameFolderDialog projectId={projectId} folder={asking.folder} onClose={close} />}
      {asking?.what === 'move' && (
        <MoveDocumentDialog projectId={projectId} document={asking.document} folders={tree.folders} onClose={close} />
      )}
      {asking?.what === 'delete' && (
        <DeleteDocumentDialog projectId={projectId} document={asking.document} onClose={close} />
      )}
      {taken.length > 0 && (
        <Dialog
          title={`Replace ${plural(taken.length, 'document')}?`}
          onClose={() => setTaken([])}
          actions={
            <>
              <span className="pc-spacer" />
              <Button variant="ghost" onClick={() => setTaken([])}>
                Keep what is here
              </Button>
              <Button variant="primary" disabled={change.isPending} onClick={replace}>
                Replace
              </Button>
            </>
          }
        >
          <p>These names are already used in this folder. Replacing saves a new version, and the history keeps the old one.</p>
          <ul>
            {taken.map(({ name }) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </Dialog>
      )}
    </section>
  );
}

const RowMenu = ({ name, items }: { name: string; items: MenuItem[] }) => (
  <Menu
    label={`Actions for ${name}`}
    trigger={<Icon name="more" />}
    triggerClassName="pc-btn pc-btn--ghost pc-btn--sm icon-btn"
    items={items}
  />
);
