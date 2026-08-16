/** Démarrage autonome : un port, un process, le client statique servi avec. */

import { createPuzzlotomServer, SOCKET_PATH } from './app.js';

// 3007 : les six voisins occupent 3001 à 3006.
const PORT = Number(process.env.PORT ?? 3007);

createPuzzlotomServer().listen(PORT, () => {
  console.log(`Puzzlotom écoute sur http://localhost:${String(PORT)} (canal ${SOCKET_PATH})`);
});
