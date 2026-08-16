/**
 * Scénario de bout en bout sur le canal natif.
 *
 * Il vérifie ce que les tests unitaires ne peuvent pas : qu'un vrai client
 * parle bien au serveur à travers le nouveau transport, accusés compris.
 * L'image, seul message lourd du jeu, est envoyée pour de vrai — c'est elle qui
 * impose sa taille au cadrage, et un cadre trop petit la rejetterait.
 *
 *     PUZZLOTOM_CHANNEL_URL=wss://… npx tsx packages/server/src/smoke-ws.ts
 */

import { WebSocket } from 'ws';

import { Channel, CHANNEL_PATH, type SocketLike } from '@puzzlotom/engine';

import { createPuzzlotomServer } from './app.js';

function fail(message: string): never {
  console.error(`ÉCHEC : ${message}`);
  process.exit(1);
}

function adapt(url: string): SocketLike {
  const socket = new WebSocket(url);
  const like: SocketLike = {
    send: (data) => socket.send(data),
    close: () => socket.close(),
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
  };
  socket.onopen = () => like.onopen?.();
  socket.onclose = () => like.onclose?.();
  socket.onerror = () => like.onerror?.();
  socket.onmessage = (event: { data: unknown }) => {
    like.onmessage?.({ data: String(event.data) });
  };
  return like;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Un PNG minuscule mais valide, pour éprouver le chemin de l'image. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main(): Promise<void> {
  const external = process.env.PUZZLOTOM_CHANNEL_URL;
  let server: ReturnType<typeof createPuzzlotomServer> | null = null;
  let url: string;

  if (external !== undefined && external.length > 0) {
    url = external;
  } else {
    process.env.PUZZLOTOM_NATIVE_CHANNEL = '1';
    server = createPuzzlotomServer();
    await new Promise<void>((resolve) => server?.listen(0, resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') fail('port introuvable');
    url = `ws://127.0.0.1:${String(address.port)}${CHANNEL_PATH}`;
  }
  console.log(`Serveur visé : ${url}`);

  const channel = new Channel(() => adapt(url));
  let syncs = 0;
  channel.on('sync', () => {
    syncs += 1;
  });
  while (!channel.connected) await wait(25);

  const table = await channel.request<{ code: string }>('room:create', {
    name: 'Sentinelle',
    options: { pieces: 12, rotated: false },
  });
  console.log(`Table ${table.code} créée`);

  await channel.request('room:image', { data: PIXEL, name: 'point.png', ratio: 1 });
  console.log('Image acceptée par le canal');

  await channel.request('room:start', {});
  await wait(500);
  if (syncs === 0) fail('aucun état reçu');
  console.log(`Partie lancée, ${String(syncs)} états reçus`);

  channel.close();
  server?.close();
  console.log('Tout est vert.');
  process.exit(0);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
