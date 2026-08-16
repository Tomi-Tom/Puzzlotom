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
  socketPathFor,
  type Ack,
  type ClientToServerEvents,
  type GameEvent,
  type ServerToClientEvents,
} from '@puzzlotom/engine';

import { RoomError, RoomManager, type Room } from './rooms.js';

export const SOCKET_PATH = socketPathFor(process.env);

const SWEEP_MS = 30_000;

function fail(message: string, code?: string): Ack<never> {
  return code === undefined ? { ok: false, error: message } : { ok: false, error: message, code };
}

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

  const mgr = new RoomManager();

  /** Envoie l'état à chaque joueur connecté de la table. */
  const push = (room: Room, events: GameEvent[] = []): void => {
    const payload = {
      room: mgr.roomView(room),
      game: mgr.gameView(room),
      events,
      serverNow: Date.now(),
    };
    for (const socketId of mgr.audience(room)) io.to(socketId).emit('sync', payload);
  };

  mgr.onBroadcast((room, events) => push(room, events));

  const guard = <T>(ack: (result: Ack<T>) => void, run: () => T): void => {
    try {
      ack({ ok: true, data: run() });
    } catch (error) {
      if (error instanceof RoomError) ack(fail(error.message, error.code));
      else ack(fail('Une erreur inattendue est survenue'));
    }
  };

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      guard(ack, () => {
        const { room, join } = mgr.createRoom(payload?.name ?? '', payload?.options, socket.id);
        push(room);
        return { code: room.code, playerId: join.playerId, token: join.token };
      });
    });

    socket.on('room:join', (payload, ack) => {
      guard(ack, () => {
        const code = typeof payload?.code === 'string' ? payload.code : '';
        const join = mgr.joinRoom(code, payload?.name ?? '', payload?.token, socket.id);
        return { code: code.toUpperCase(), playerId: join.playerId, token: join.token };
      });
    });

    socket.on('room:options', (payload, ack) => {
      guard(ack, () => {
        mgr.setOptions(socket.id, payload?.options);
        return null;
      });
    });

    socket.on('room:image', (payload, ack) => {
      guard(ack, () => {
        mgr.setImage(socket.id, payload?.data ?? '', payload?.name ?? '', payload?.ratio ?? 1);
        return null;
      });
    });

    socket.on('room:start', (_payload, ack) => {
      guard(ack, () => {
        mgr.start(socket.id);
        return null;
      });
    });

    socket.on('game:act', (payload, ack) => {
      guard(ack, () => {
        mgr.act(socket.id, payload.action);
        return null;
      });
    });

    /**
     * Un glissement en cours.
     *
     * Sans accusé de réception, et sans passer par le moteur : c'est du décor.
     * Le joueur qui glisse voit déjà sa pièce bouger chez lui ; ce message
     * n'existe que pour que les autres la voient bouger aussi. Une perte n'a
     * aucune conséquence, la position juste arrivera au lâcher.
     */
    socket.on('game:drag', (payload) => {
      const found = mgr.locate(socket.id);
      if (!found) return;
      const { room, player } = found;
      if (room.game === null) return;

      const piece = room.game.pieces[payload?.piece ?? -1];
      // On ne relaie que ce que ce joueur tient vraiment : sinon n'importe qui
      // pourrait faire danser les pièces des autres sur leur écran.
      if (piece === undefined || room.game.held[piece.group] !== player.id) return;

      const drag = { piece: piece.id, x: payload.x, y: payload.y, by: player.id };
      for (const socketId of mgr.audience(room)) {
        if (socketId !== socket.id) io.to(socketId).emit('drag', drag);
      }
    });

    socket.on('room:leave', (_payload, ack) => {
      const room = mgr.leave(socket.id);
      ack({ ok: true, data: null });
      if (room) push(room);
    });

    socket.on('disconnect', () => {
      const room = mgr.disconnect(socket.id);
      if (room) push(room);
    });
  });

  const sweeper = setInterval(() => {
    for (const room of mgr.sweep()) push(room);
  }, SWEEP_MS);
  sweeper.unref?.();

  app.get('/health', (_req, res) => {
    res.json({ ok: true, tables: mgr.size(), path: SOCKET_PATH });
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
