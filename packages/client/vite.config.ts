import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import { configVitestRendu } from '@tombp/arcade/test';

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// `configVitestRendu` pose jsdom, `globals` et la mise en scène commune de la
// collection (doublures de `matchMedia` et d'`AudioContext`, nettoyage entre
// deux tests) ; notre propre `setup.ts` vient après, pour les matchers.
export default defineConfig(
  configVitestRendu({
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@puzzlotom/engine': resolve('../engine/src/index.ts'),
        '@': resolve('./src'),
      },
    },
    // Le banc de mesure (`banc.html`) n'est construit que sur demande : il ne
    // part jamais en ligne avec le jeu.
    ...(process.env.PUZZLOTOM_BANC === '1'
      ? {
          build: {
            outDir: 'dist-banc',
            rollupOptions: {
              input: { index: resolve('./index.html'), banc: resolve('./banc.html') },
            },
          },
        }
      : {}),
    server: {
      host: true,
      port: 5178,
      // `PUZZLOTOM_PORT` laisse deux copies du jeu tourner côte à côte : un
      // serveur par copie, chacune sur son port.
      proxy: {
        '/socket.io': {
          target: `http://localhost:${process.env.PUZZLOTOM_PORT ?? '3007'}`,
          ws: true,
        },
      },
    },
    test: {
      setupFiles: ['./src/test/setup.ts'],
    },
  }),
);
