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
    server: {
      host: true,
      port: 5178,
      proxy: { '/socket.io': { target: 'http://localhost:3007', ws: true } },
    },
    test: {
      setupFiles: ['./src/test/setup.ts'],
      // Le `dist/` publié du paquet commun importe ses voisins sans extension
      // (`from './fiches'`) : Vite sait résoudre, Node non. Vitest externalise
      // `node_modules` par défaut et le chargerait donc nativement, où il
      // casse. On le fait passer par la transformation de Vite, en attendant
      // que le paquet émette des chemins complets.
      server: { deps: { inline: ['@tombp/arcade'] } },
    },
  }),
);
