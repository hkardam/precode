import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Same origin as the API, so the session cookie works without CORS.
    proxy: { '/api': 'http://127.0.0.1:4100' },
  },
});
