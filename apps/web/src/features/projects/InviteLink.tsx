import type { Invite } from '@cadence/contracts';
import { Button, Dialog } from '@cadence/ui';
import { CopyField } from '../../lib/CopyField.tsx';

/** Shows a new link. The server keeps only its hash, so this is the one chance to copy it. */
export function InviteLink({ invite, url, onClose }: { invite: Invite; url: string; onClose: () => void }) {
  return (
    <Dialog
      title="Send them this link"
      onClose={onClose}
      actions={
        <>
          <span className="pc-spacer" />
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <p>
        Cadence doesn’t send email yet, so pass this link on to <strong>{invite.email}</strong> yourself. It is shown only
        once.
      </p>
      <CopyField label="Invitation link" value={url} />
      <p className="small pc-muted">
        It works once, only for that address, until{' '}
        {new Date(invite.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.
      </p>
    </Dialog>
  );
}
