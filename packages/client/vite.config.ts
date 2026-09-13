import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@puzzlotom/engine': resolve('../engine/src/index.ts'),
      '@': resolve('./src'),
    },
  },
  server: {
    host: true,
    port: 5178,
    proxy: { '/socket.io': { target: 'http://localhost:3007', ws: true } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
