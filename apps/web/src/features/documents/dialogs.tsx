import {
  documentTypeLabels,
  documentTypeOf,
  documentTypes,
  type DocumentSummary,
  type Folder,
} from '@cadence/contracts';
import { Button, Dialog, Field } from '@cadence/ui';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import { folderChoices } from './tree.ts';
import { storeDocument, useDocumentChange } from './useDocumentChange.ts';

interface FormDialogProps {
  projectId: string;
  title: string;
  action: string;
  isDangerous?: boolean;
  onSubmit: (form: FormData) => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

function FormDialog({ projectId, title, action, isDangerous = false, onSubmit, onClose, children }: FormDialogProps) {
  const change = useDocumentChange(projectId);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          {change.isError && (
            <p className="form-error" role="alert">
              {messageOf(change.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="document-form" variant={isDangerous ? 'danger' : 'primary'} disabled={change.isPending}>
            {action}
          </Button>
        </>
      }
    >
      <form
        id="document-form"
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          change.mutate(async () => {
            await onSubmit(form);
            onClose();
          });
        }}
      >
        {children}
      </form>
    </Dialog>
  );
}

const NameField = ({ defaultValue, placeholder }: { defaultValue?: string; placeholder?: string }) => (
  <Field label="Name">
    <input
      className="pc-input"
      name="name"
      required
      maxLength={120}
      autoFocus
      autoComplete="off"
      defaultValue={defaultValue}
      placeholder={placeholder}
    />
  </Field>
);

interface Place {
  projectId: string;
  folderId: string | null;
  onClose: () => void;
}

export function NewDocumentDialog({ projectId, folderId, onClose }: Place) {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <FormDialog
      projectId={projectId}
      title="New document"
      action="Create document"
      onClose={onClose}
      onSubmit={async (form) => {
        const typed = String(form.get('name')).trim();
        const name = documentTypeOf(typed) ? typed : `${typed}.${String(form.get('type'))}`;
        const document = await api.createDocument(projectId, { name, folderId });
        storeDocument(client, projectId, document);
        void navigate(`/projects/${projectId}/cadence/documents/${document.id}`);
      }}
    >
      <div className="field-row">
        <NameField placeholder="Payments spec" />
        <Field label="Type">
          <select className="pc-input" name="type" defaultValue="md">
            {documentTypes.map((type) => (
              <option key={type} value={type}>
                {documentTypeLabels[type]} (.{type})
              </option>
            ))}
          </select>
        </Field>
      </div>
    </FormDialog>
  );
}

export function NewFolderDialog({ projectId, folderId, onClose }: Place) {
  return (
    <FormDialog
      projectId={projectId}
      title="New folder"
      action="Create folder"
      onClose={onClose}
      onSubmit={async (form) => {
        await api.createFolder(projectId, { name: String(form.get('name')), parentId: folderId });
      }}
    >
      <NameField placeholder="Specs" />
    </FormDialog>
  );
}

export function RenameFolderDialog({ projectId, folder, onClose }: { projectId: string; folder: Folder; onClose: () => void }) {
  return (
    <FormDialog
      projectId={projectId}
      title={`Rename ${folder.name}`}
      action="Rename"
      onClose={onClose}
      onSubmit={async (form) => {
        await api.renameFolder(projectId, folder.id, { name: String(form.get('name')) });
      }}
    >
      <NameField defaultValue={folder.name} />
    </FormDialog>
  );
}

interface DocumentDialogProps {
  projectId: string;
  document: DocumentSummary;
  onClose: () => void;
}

export function MoveDocumentDialog({
  projectId,
  document,
  folders,
  onClose,
}: DocumentDialogProps & { folders: readonly Folder[] }) {
  const client = useQueryClient();
  return (
    <FormDialog
      projectId={projectId}
      title="Rename or move"
      action="Save"
      onClose={onClose}
      onSubmit={async (form) => {
        const input = { name: String(form.get('name')), folderId: String(form.get('folder')) || null };
        storeDocument(client, projectId, await api.updateDocument(projectId, document.id, input));
      }}
    >
      <NameField defaultValue={document.name} />
      <Field label="Folder">
        <select className="pc-input" name="folder" defaultValue={document.folderId ?? ''}>
          <option value="">Documents (top level)</option>
          {folderChoices(folders).map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
    </FormDialog>
  );
}

export function DeleteDocumentDialog({
  projectId,
  document,
  onDeleted,
  onClose,
}: DocumentDialogProps & { onDeleted?: () => void }) {
  const client = useQueryClient();
  return (
    <FormDialog
      projectId={projectId}
      title={`Delete ${document.name}?`}
      action="Delete document"
      isDangerous
      onClose={onClose}
      onSubmit={async () => {
        await api.deleteDocument(projectId, document.id);
        client.setQueryData(queries.documents(projectId).queryKey, (tree) =>
          tree && { ...tree, documents: tree.documents.filter(({ id }) => id !== document.id) },
        );
        showToast(`Deleted ${document.name}.`);
        onDeleted?.();
      }}
    >
      <p>This deletes the document and all its earlier versions for everyone. It can’t be undone.</p>
    </FormDialog>
  );
}
