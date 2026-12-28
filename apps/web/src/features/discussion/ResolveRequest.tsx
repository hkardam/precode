import type { Comment } from '@cadence/contracts';
import { Badge, Button } from '@cadence/ui';
import { api, useTaskChange } from '../../lib/api.ts';

/** Whether a change request is still open, and the button to close it. */
export function ResolveRequest({ taskKey, request }: { taskKey: string; request: Comment }) {
  const change = useTaskChange(taskKey);
  if (request.resolvedAt) return <Badge tone="approved">Resolved</Badge>;
  return (
    <>
      <Badge tone="rejected">Open</Badge>
      {request.can.resolve && (
        <Button
          size="sm"
          icon="check"
          disabled={change.isPending}
          onClick={() => change.mutate(() => api.resolveChangeRequest(request.id))}
        >
          Resolve
        </Button>
      )}
    </>
  );
}
