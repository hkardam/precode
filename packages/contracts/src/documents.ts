import { z } from 'zod';
import { userRefSchema } from './models.ts';

/** Only plain text formats, by the ending of the file's name. */
export const documentTypes = ['txt', 'md', 'json', 'xml', 'html', 'css', 'js'] as const;
export type DocumentType = (typeof documentTypes)[number];

export const documentTypeLabels: Record<DocumentType, string> = {
  txt: 'Text',
  md: 'Markdown',
  json: 'JSON',
  xml: 'XML',
  html: 'HTML',
  css: 'CSS',
  js: 'JavaScript',
};

export const maxDocumentBytes = 1024 * 1024;

export function documentTypeOf(name: string): DocumentType | null {
  const ending = /[^.]\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase();
  return documentTypes.find((type) => type === ending) ?? null;
}

// Names end up in downloads and in the addresses inside HTML files.
const fileName = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^/\\\p{Cc}]+$/u, 'A name can’t contain slashes')
  .refine((name) => name !== '.' && name !== '..', 'Choose another name');

const documentName = fileName.refine((name) => documentTypeOf(name) !== null, {
  message: `The name has to end in ${documentTypes.map((type) => `.${type}`).join(', ')}`,
});

const content = z
  .string()
  .refine((text) => !text.includes('\0'), 'This is not a text file')
  .refine((text) => new TextEncoder().encode(text).length <= maxDocumentBytes, 'A document can be up to 1 MB');

const version = z.number().int().positive();
/** Null is the top level. */
const folderId = z.uuid().nullable();

export const createDocumentSchema = z.object({
  name: documentName,
  folderId: folderId.default(null),
  content: content.default(''),
});
export type CreateDocumentInput = z.input<typeof createDocumentSchema>;

export const updateDocumentSchema = z.object({ name: documentName, folderId }).partial();
export type UpdateDocumentInput = z.input<typeof updateDocumentSchema>;

/** Names the version that was edited, so nobody overwrites text they never saw. */
export const saveDocumentSchema = z.object({ version, content });
export type SaveDocumentInput = z.input<typeof saveDocumentSchema>;

export const createFolderSchema = z.object({ name: fileName, parentId: folderId.default(null) });
export type CreateFolderInput = z.input<typeof createFolderSchema>;

export const renameFolderSchema = z.object({ name: fileName });
export type RenameFolderInput = z.input<typeof renameFolderSchema>;

export const folderSchema = z.object({ id: z.uuid(), name: z.string(), parentId: folderId });
export type Folder = z.infer<typeof folderSchema>;

export const documentSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: z.enum(documentTypes),
  folderId,
  version,
  updatedAt: z.iso.datetime(),
  updatedBy: userRefSchema,
  can: z.object({ edit: z.boolean(), delete: z.boolean() }),
});
export type DocumentSummary = z.infer<typeof documentSummarySchema>;

export const documentDetailSchema = documentSummarySchema.extend({ content: z.string() });
export type DocumentDetail = z.infer<typeof documentDetailSchema>;

/** Every folder and document of a project, by name. */
export const documentTreeSchema = z.object({
  folders: z.array(folderSchema),
  documents: z.array(documentSummarySchema),
  can: z.object({ edit: z.boolean() }),
});
export type DocumentTree = z.infer<typeof documentTreeSchema>;

export const documentVersionSchema = z.object({ version, savedAt: z.iso.datetime(), savedBy: userRefSchema });
export type DocumentVersion = z.infer<typeof documentVersionSchema>;

export const documentVersionDetailSchema = documentVersionSchema.extend({ content: z.string() });
export type DocumentVersionDetail = z.infer<typeof documentVersionDetailSchema>;
