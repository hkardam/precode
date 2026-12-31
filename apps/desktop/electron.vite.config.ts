import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

/** The built page may only load its own files. In development Vite needs more than that. */
function contentPolicy(): Plugin {
  const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:";
  return {
    name: 'content-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig({
  main: {
    build: { outDir: 'dist/main', rolldownOptions: { input: 'src/main/index.ts' } },
  },
  preload: {
    build: {
      outDir: 'dist/preload',
      // A sandboxed page can only have a CommonJS preload script.
      rolldownOptions: { input: 'src/preload/index.ts', output: { format: 'cjs', entryFileNames: 'index.cjs' } },
    },
  },
  renderer: {
    root: 'src/renderer',
    build: { outDir: 'dist/renderer', rolldownOptions: { input: join(import.meta.dirname, 'src/renderer/index.html') } },
    // Not the web app's port, so both can run at once.
    server: { port: 5174, strictPort: true },
    plugins: [react(), contentPolicy()],
  },
});
