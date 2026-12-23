export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function update(next: readonly Toast[]) {
  toasts = next;
  listeners.forEach((listener) => listener());
}

export const toastStore = {
  get: () => toasts,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  dismiss: (id: number) => update(toasts.filter((toast) => toast.id !== id)),
};

export function showToast(message: string, tone: Toast['tone'] = 'info') {
  const id = nextId++;
  update([...toasts.filter((toast) => toast.message !== message), { id, message, tone }]);
  setTimeout(() => toastStore.dismiss(id), tone === 'error' ? 8000 : 4500);
}
