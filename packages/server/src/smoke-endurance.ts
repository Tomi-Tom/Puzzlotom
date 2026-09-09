/**
 * La preuve du chantier : deux connexions séparées qui retrouvent la même
 * table après plus de cinq minutes sans rien échanger.
 *
 * Tout le travail de cette tâche — le worker, le Durable Object — n'a été
 * fait que pour ça. Une fonction Vercel coupe la connexion à 300 s parce
 * qu'elle vit dans une invocation, et deux joueurs qui arrivent en même
 * temps peuvent atterrir sur deux processus qui ne se connaissent pas
 * (`docs/HEBERGEMENT.md`). Un Durable Object n'a ni l'un ni l'autre défaut :
 * ce script vérifie les deux à la fois, avec deux connexions distinctes
 * vers la même URL.
 *
 *     PUZZLOTOM_CHANNEL_URL=wss://… npx tsx packages/server/src/smoke-endurance.ts
 *     PUZZLOTOM_HOLD_MS=8000 PUZZLOTOM_CHANNEL_URL=wss://… npx tsx packages/server/src/smoke-endurance.ts   # sanity rapide
 */

import { WebSocket } from 'ws';

import { Channel, type SocketLike } from '@puzzlotom/engine';

const HOLD_MS = Number(process.env.PUZZLOTOM_HOLD_MS ?? 360_000);

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const url = process.env.PUZZLOTOM_CHANNEL_URL;
  if (url === undefined || url.length === 0) fail('PUZZLOTOM_CHANNEL_URL est requis');

  let drops = 0;
  const host = new Channel(() => adapt(url));
  host.on('disconnect', () => {
    drops += 1;
    console.log(`  … coupure ${String(drops)} à ${new Date().toISOString()}`);
  });

  while (!host.connected) await wait(50);
  const table = await host.request<{ code: string }>('room:create', {
    name: 'Sentinelle A',
    options: { pieces: 12, rotation: false },
  });
  console.log(`Table ${table.code} ouverte sur ${url}`);
  await host.request('room:image', { data: PIXEL, name: 'point.png', ratio: 1 });

  const start = Date.now();
  console.log(`On ne touche plus à rien pendant ${String(Math.round(HOLD_MS / 1000))} s…`);
  while (Date.now() - start < HOLD_MS) {
    await wait(Math.min(30_000, HOLD_MS));
    console.log(
      `  ${String(Math.round((Date.now() - start) / 1000))} s — connecté : ${String(host.connected)}`,
    );
  }
  const elapsed = Math.round((Date.now() - start) / 1000);

  // Une seconde connexion, ouverte APRÈS l'attente : c'est elle qui prouve
  // qu'il n'y a pas deux mémoires. Sur l'hébergement en fonctions, deux
  // connexions ouvertes à des instants différents pouvaient atterrir sur
  // deux processus qui s'ignoraient (docs/socket-et-vercel.md, §3).
  const guest = new Channel(() => adapt(url));
  while (!guest.connected) await wait(50);

  let sawImage = false;
  guest.on('sync', (payload: { room: { image: string | null } }) => {
    if (payload.room.image !== null) sawImage = true;
  });

  const joined = await guest.request<{ code: string }>('room:join', {
    code: table.code,
    name: 'Sentinelle B',
  });
  console.log(`La seconde connexion a rejoint ${joined.code}`);

  await wait(500);
  if (!sawImage) fail('la seconde connexion ne voit ni la table ni l’image — deux mémoires distinctes');

  console.log('');
  console.log(`Tenu ${String(elapsed)} s sans rien envoyer sur la première connexion.`);
  console.log(`  coupures subies : ${String(drops)}`);
  console.log('  la seconde connexion a retrouvé la table et l’image : oui');

  if (elapsed < 300) fail('l’attente n’a pas dépassé le plafond qu’on teste');
  if (drops > 0) fail('la connexion a été coupée puis rétablie : le plafond existe encore');

  console.log('');
  console.log('Aucune coupure au-delà de cinq minutes, et les deux connexions voient la même table.');
  host.close();
  guest.close();
  process.exit(0);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
