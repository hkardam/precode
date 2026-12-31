import { Store } from './store.ts';

/** How the window is arranged. Kept for the next start. */
export interface Layout {
  theme: 'light' | 'dark';
  sidebar: 'files' | 'changes';
  sidebarWidth: number;
  isTerminalOpen: boolean;
  terminalHeight: number;
}

const key = 'cadence-layout';

function load(): Layout {
  const standard: Layout = {
    theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    sidebar: 'files',
    sidebarWidth: 270,
    isTerminalOpen: true,
    terminalHeight: 240,
  };
  try {
    return { ...standard, ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Layout>) };
  } catch {
    return standard;
  }
}

export const layout = new Store<Layout>(load());

export function applyTheme() {
  document.documentElement.dataset.theme = layout.get().theme;
}

export function arrange(change: Partial<Layout>) {
  layout.set({ ...layout.get(), ...change });
  localStorage.setItem(key, JSON.stringify(layout.get()));
  applyTheme();
}
