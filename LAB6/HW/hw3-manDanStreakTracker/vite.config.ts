import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env['API_URL'] ?? 'http://127.0.0.1:4241';

export default defineConfig({
  // GitHub Pages serves the static demo from /<repo>/...; everything else from /.
  base: process.env['VITE_BASE'] ?? '/',
  plugins: [react()],
  build: { sourcemap: 'hidden' },
  server: { port: 5241, strictPort: true, proxy: { '/api': API } },
  preview: { port: 5241, strictPort: true, proxy: { '/api': API } },
});
