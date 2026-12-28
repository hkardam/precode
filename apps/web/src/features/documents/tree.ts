import type { DocumentTree, Folder } from '@cadence/contracts';

/** The folder and the ones it is in, outermost first. */
export function folderPath(folders: readonly Folder[], id: string | null): Folder[] {
  const folder = folders.find((candidate) => candidate.id === id);
  return folder ? [...folderPath(folders, folder.parentId), folder] : [];
}

/** Every folder with its full path, for choosing one from a list. */
export const folderChoices = (folders: readonly Folder[]) =>
  folders
    .map(({ id }) => ({ id, label: folderPath(folders, id).map(({ name }) => name).join(' / ') }))
    .sort((a, b) => a.label.localeCompare(b.label));

export const itemsIn = ({ folders, documents }: DocumentTree, folderId: string | null) => ({
  folders: folders.filter((folder) => folder.parentId === folderId),
  documents: documents.filter((document) => document.folderId === folderId),
});
