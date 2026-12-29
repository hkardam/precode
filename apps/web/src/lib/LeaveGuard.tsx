import { Button, Dialog } from '@cadence/ui';
import { useEffect, type RefObject } from 'react';
import { useBlocker } from 'react-router';

export interface LeaveGuardProps {
  /** What was changed, to name it in the question. */
  name: string;
  isChanged: boolean;
  /** Set once there is nothing left to save, such as after deleting it. */
  isGone: RefObject<boolean>;
}

/** Asks before someone leaves the page with text they haven't saved. */
export function LeaveGuard({ name, isChanged, isGone }: LeaveGuardProps) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isChanged && !isGone.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isChanged]);

  if (blocker.state !== 'blocked') return null;
  return (
    <Dialog
      title="Leave without saving?"
      onClose={() => blocker.reset()}
      actions={
        <>
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={() => blocker.reset()}>
            Stay
          </Button>
          <Button variant="danger" onClick={() => blocker.proceed()}>
            Leave
          </Button>
        </>
      }
    >
      <p>What you changed in {name} will be lost.</p>
    </Dialog>
  );
}
