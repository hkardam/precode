import type { Invite } from '@cadence/contracts';
import { Button, Dialog } from '@cadence/ui';
import { showToast } from '../../lib/toast.ts';

/** Shows a new link. The server keeps only its hash, so this is the one chance to copy it. */
export function InviteLink({ invite, url, onClose }: { invite: Invite; url: string; onClose: () => void }) {
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => showToast('Link copied.'),
      () => showToast('The browser blocked copying. Select the link instead.', 'error'),
    );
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
      <div className="link-row">
        <input
          className="pc-input pc-mono"
          readOnly
          value={url}
          aria-label="Invitation link"
          onFocus={(event) => event.target.select()}
        />
        <Button variant="primary" icon="copy" onClick={() => void copy()}>
          Copy
        </Button>
      </div>
      <p className="small pc-muted">
        It works once, only for that address, until{' '}
        {new Date(invite.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.
      </p>
    </Dialog>
  );
}
