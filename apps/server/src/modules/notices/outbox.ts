import type { ActivityKind } from '@cadence/contracts';
import type { Db } from '../../db/client.ts';
import { outbox } from '../../db/schema.ts';

const worthTelling = new Set<ActivityKind>(['created', 'assigned', 'submitted', 'changes_requested', 'approved']);

/**
 * Queues an event for delivery to chat. Call it inside the transaction that made the change, so a message
 * is never sent for something that was rolled back, and never lost when Slack is down.
 */
export async function queueActivity(tx: Db, activityId: string, kind: ActivityKind): Promise<void> {
  if (worthTelling.has(kind)) await tx.insert(outbox).values({ activityId });
}

/** Queues something that was written, so the people it mentions hear about it. */
export async function queueWriting(
  tx: Db,
  source: { commentId: string } | { noteId: string } | { noteReplyId: string },
): Promise<void> {
  await tx.insert(outbox).values(source);
}
