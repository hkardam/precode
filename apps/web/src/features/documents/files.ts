import { documentTypeOf, documentTypes, maxDocumentBytes, type DocumentDetail } from '@cadence/contracts';

export const acceptedFiles = documentTypes.map((type) => `.${type}`).join(',');

/** The text of a file, or why it can't be uploaded. */
export async function readFile(file: File): Promise<{ text: string } | { problem: string }> {
  if (!documentTypeOf(file.name)) return { problem: `${file.name}: this type isn’t supported.` };
  if (file.size > maxDocumentBytes) return { problem: `${file.name}: larger than 1 MB.` };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (!text.includes('\0')) return { text };
  } catch {
    // Not UTF-8, or the file is gone.
  }
  return { problem: `${file.name}: not a UTF-8 text file.` };
}

/** Made in the browser, so the server never has to serve someone's HTML. */
export function download({ name, content }: Pick<DocumentDetail, 'name' | 'content'>) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
