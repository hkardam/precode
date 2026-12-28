import { ApiError, type DocumentDetail } from '@cadence/contracts';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { queries } from '../../lib/api.ts';

export function storeDocument(client: QueryClient, projectId: string, document: DocumentDetail) {
  client.setQueryData(queries.document(projectId, document.id).queryKey, document);
  void client.invalidateQueries({ queryKey: queries.documents(projectId).queryKey });
  void client.invalidateQueries({ queryKey: queries.documentVersions(projectId, document.id).queryKey });
}

/** Runs a change to folders or documents, then reads the list again. */
export function useDocumentChange(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: () => Promise<void>) => change(),
    onSettled: () => client.invalidateQueries({ queryKey: queries.documents(projectId).queryKey }),
  });
}

export const isConflict = (error: unknown, code: string) => error instanceof ApiError && error.code === code;
