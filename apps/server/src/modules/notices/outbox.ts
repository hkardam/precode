import type { ActivityKind } from '@cadence/contracts';
import type { Db } from '../../db/client.ts';
import { outbox } from '../../db/schema.ts';

const worthTelling = new Set<ActivityKind>(['assigned', 'submitted', 'changes_requested', 'approved']);

/**
 * Queues an event for delivery to chat. Call it inside the transaction that made the change, so a message
 * is never sent for something that was rolled back, and never lost when Slack is down.
 */
export async function queueActivity(tx: Db, activityId: string, kind: ActivityKind): Promise<void> {
  if (worthTelling.has(kind)) await tx.insert(outbox).values({ activityId });
}

export async function queueComment(tx: Db, commentId: string): Promise<void> {
  await tx.insert(outbox).values({ commentId });
}
