import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Serves the whiteboard's fonts from our own address. Excalidraw would otherwise fetch them from a public server. */
function excalidrawFonts(): Plugin {
  const main = createRequire(import.meta.url).resolve('@excalidraw/excalidraw');
  const root = join(main.slice(0, main.lastIndexOf(`${sep}dist${sep}`)), 'dist', 'prod');
  return {
    name: 'excalidraw-fonts',
    configureServer(server) {
      server.middlewares.use('/excalidraw/fonts', async (request, response, next) => {
        const path = /^\/([\w-]+)\/([\w-]+\.woff2)$/.exec((request.url ?? '').split('?')[0]!);
        const font = path && (await readFile(join(root, 'fonts', path[1]!, path[2]!)).catch(() => null));
        if (!font) return next();
        response.setHeader('content-type', 'font/woff2');
        response.end(font);
      });
    },
    async generateBundle() {
      for (const file of await readdir(join(root, 'fonts'), { recursive: true, withFileTypes: true })) {
        if (!file.name.endsWith('.woff2')) continue;
        const path = join(file.parentPath, file.name);
        const fileName = join('excalidraw', path.slice(root.length + 1)).split(sep).join('/');
        this.emitFile({ type: 'asset', fileName, source: await readFile(path) });
      }
    },
  };
}

const apiPort = 4100;

export default defineConfig({
  // Vite's proxy doesn't pass on WebSockets when it runs on Bun, so in development whiteboards go to the API itself.
  define: { 'import.meta.env.DEV_API_PORT': JSON.stringify(String(apiPort)) },
  plugins: [react(), excalidrawFonts()],
  server: {
    port: 5173,
    strictPort: true,
    // Same origin as the API, so the session cookie works without CORS.
    proxy: { '/api': `http://127.0.0.1:${apiPort}` },
  },
});
