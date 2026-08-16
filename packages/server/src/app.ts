/**
 * Le serveur temps réel.
 *
 * Il fait autorité sur les positions lâchées et sur rien d'autre. Les
 * glissements en cours le traversent sans s'arrêter : ils sont relayés aux
 * autres joueurs et jamais enregistrés. C'est la seule façon de tenir soixante
 * images par seconde et par joueur sans faire passer chacune par la machine à
 * états.
 */

import { createServer, type Server as HttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import { Server as IOServer } from 'socket.io';

import {
  MAX_IMAGE_BYTES,
  setMaxFrameBytes,
  socketPathFor,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@puzzlotom/engine';

import { ChannelIO } from './channel-io.js';
import { wireGame, type MinimalIO } from './wire.js';
import { mountChannel } from './ws-node.js';

export const SOCKET_PATH = socketPathFor(process.env);

/**
 * Une image de table doit tenir dans un cadre.
 *
 * C'est le seul message lourd du jeu, et il impose sa taille au canal comme il
 * l'imposait déjà à Socket.IO. Réglé ici, une fois, avant qu'aucun cadre ne
 * soit décodé.
 */
setMaxFrameBytes(MAX_IMAGE_BYTES + 64 * 1024);

export function createPuzzlotomServer(): HttpServer {
  const app = express();
  const http = createServer(app);

  const io = new IOServer<ClientToServerEvents, ServerToClientEvents>(http, {
    path: SOCKET_PATH,
    cors: { origin: true },
    /*
     * Une image de table passe par ce canal, une fois par partie. C'est le seul
     * message lourd du jeu, et il impose sa taille : les jeux de cartes de la
     * maison se contentent de seize kilooctets, ici il faut de quoi transporter
     * une photo compressée. La limite reste basse par rapport à ce qu'un
     * navigateur enverrait sans y penser — c'est au client de compresser avant.
     */
    maxHttpBufferSize: MAX_IMAGE_BYTES + 64 * 1024,
  });

  const wired = wireGame(io as unknown as MinimalIO);

  // Le canal natif, à côté de Socket.IO et non à sa place, et éteint par
  // défaut : les deux transports ont chacun leurs tables, et une table ouverte
  // sur l'un est invisible depuis l'autre.
  if (process.env.PUZZLOTOM_NATIVE_CHANNEL === '1') {
    const channel = new ChannelIO();
    wireGame(channel as unknown as MinimalIO);
    mountChannel(http, channel, { maxPayload: MAX_IMAGE_BYTES + 64 * 1024 });
  }


  app.get('/health', (_req, res) => {
    res.json({ ok: true, tables: wired.size(), path: SOCKET_PATH });
  });

  const here = dirname(fileURLToPath(import.meta.url));
  const dist = join(here, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/.*/, (_req, res) => {
      res.sendFile(join(dist, 'index.html'));
    });
  }

  return http;
}
