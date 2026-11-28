/** Démarrage du salon local, pour le développement : un port, un processus. */

import { CHANNEL_PATH } from '@puzzlotom/engine';

import { createPuzzlotomServer } from './app.js';

// 3007 : les six voisins occupent 3001 à 3006.
const PORT = Number(process.env.PORT ?? 3007);

createPuzzlotomServer().listen(PORT, () => {
  console.log(`Le salon de Puzzlotom écoute sur ws://localhost:${String(PORT)}${CHANNEL_PATH}`);
});
