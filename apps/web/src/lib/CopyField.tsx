import { Button } from '@cadence/ui';
import { showToast } from './toast.ts';

export function CopyField({ label, value }: { label: string; value: string }) {
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => showToast('Link copied.'),
      () => showToast('The browser blocked copying. Select the link instead.', 'error'),
    );
  return (
    <div className="link-row">
      <input
        className="pc-input pc-mono"
        readOnly
        value={value}
        aria-label={label}
        onFocus={(event) => event.target.select()}
      />
      <Button variant="primary" icon="copy" onClick={() => void copy()}>
        Copy
      </Button>
    </div>
  );
}
