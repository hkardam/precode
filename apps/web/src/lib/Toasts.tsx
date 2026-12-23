import { Button } from '@cadence/ui';
import { useSyncExternalStore } from 'react';
import { toastStore } from './toast.ts';

export function Toasts() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={toast.tone === 'error' ? 'toast toast--error' : 'toast'}>
          <span className="toast__text">{toast.message}</span>
          <Button variant="ghost" size="sm" icon="close" aria-label="Dismiss" onClick={() => toastStore.dismiss(toast.id)} />
        </div>
      ))}
    </div>
  );
}
