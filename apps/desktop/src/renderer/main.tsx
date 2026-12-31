import '@cadence/ui/styles.css';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { DialogHost } from './lib/dialogs.tsx';
import { queryClient } from './lib/desktop.ts';
import { applyTheme } from './lib/layout.ts';

applyTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <DialogHost />
    </QueryClientProvider>
  </StrictMode>,
);
