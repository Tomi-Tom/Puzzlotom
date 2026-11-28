/**
 * Le salon sur un serveur HTTP Node : `/health` pour la santé, `CHANNEL_PATH`
 * pour le canal natif — exactement le protocole du Worker de production, et le
 * même câblage (`wireGame` sur `ChannelIO`).
 *
 * Il fait autorité sur les positions lâchées et sur rien d'autre. Les
 * glissements en cours le traversent sans s'arrêter : ils sont relayés aux
 * autres joueurs et jamais enregistrés. C'est la seule façon de tenir soixante
 * images par seconde et par joueur sans faire passer chacune par la machine à
 * états.
 *
 * Sert au développement (Vite relaie `/ws` jusqu'ici) et aux sondes. Rien
 * n'écoute ici : `index.ts` ouvre le port.
 */

import { createServer, type Server as HttpServer } from 'node:http';

import { CHANNEL_PATH, MAX_IMAGE_BYTES, setMaxFrameBytes } from '@puzzlotom/engine';

import { ChannelIO } from './channel-io.js';
import { wireGame, type MinimalIO } from './wire.js';
import { mountChannel } from './ws-node.js';

/**
 * Une image de table doit tenir dans un cadre.
 *
 * C'est le seul message lourd du jeu, une fois par partie, et il impose sa
 * taille au canal : de quoi transporter une photo compressée, c'est au client
 * de compresser avant. Réglé ici, une fois, avant qu'aucun cadre ne soit
 * décodé.
 */
const MAX_FRAME_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
setMaxFrameBytes(MAX_FRAME_BYTES);

export function createPuzzlotomServer(): HttpServer {
  const channel = new ChannelIO();
  const wired = wireGame(channel as unknown as MinimalIO);

  const http = createServer((request, response) => {
    if ((request.url ?? '').split('?')[0] === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true, tables: wired.size() }));
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(`Rien ici. Le salon écoute sur ${CHANNEL_PATH}.`);
  });

  mountChannel(http, channel, { maxPayload: MAX_FRAME_BYTES });
  http.on('close', () => {
    wired.stop();
  });
  return http;
}
