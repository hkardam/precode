import { statusLabels, type TaskStatus } from '@cadence/contracts';
import { Badge, type Tone } from '@cadence/ui';

const tones: Record<TaskStatus, Tone> = {
  open: 'pending',
  draft: 'neutral',
  submitted: 'review',
  changes: 'rejected',
  approved: 'approved',
  in_progress: 'review',
  done: 'approved',
};

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <Badge tone={tones[status]} className={className}>
      {statusLabels[status]}
    </Badge>
  );
}
