/**
 * Le câblage du jeu, indépendant du transport.
 *
 * Le même code sert le serveur Node de développement et le Durable Object : il
 * ne connaît de son serveur que trois gestes — écouter les connexions, écouter
 * un évènement, émettre vers une cible.
 */

import {
  type Ack,
  type ClientToServerEvents,
  type DragPayload,
  type GameEvent,
  type ServerToClientEvents,
} from '@puzzlotom/engine';

import { RoomError, RoomManager, type Room } from './rooms.js';

const SWEEP_MS = 30_000;

/**
 * Cadence de diffusion des glissements.
 *
 * Vingt par seconde : l'œil ne distingue pas mieux sur un objet qui glisse, et
 * le client interpole entre deux trames.
 */
const DRAG_BEAT_MS = 50;

/** Une connexion, telle que ce câblage la voit. */
export interface WiredSocket {
  id: string;
  on<E extends keyof ClientToServerEvents>(event: E, handler: ClientToServerEvents[E]): void;
  on(event: 'disconnect', handler: () => void): void;
}

/**
 * Le serveur, tel que ce câblage le voit : la petite part que la façade
 * `ChannelIO` implémente. Elle se présente sous ce type par un cast, ses
 * gestionnaires n'étant pas typés évènement par évènement.
 */
export interface MinimalIO {
  on(event: 'connection', handler: (socket: WiredSocket) => void): void;
  to(target: string): {
    emit<E extends keyof ServerToClientEvents>(
      event: E,
      ...payload: Parameters<ServerToClientEvents[E]>
    ): void;
  };
}

function fail(message: string, code?: string): Ack<never> {
  return code === undefined ? { ok: false, error: message } : { ok: false, error: message, code };
}

export interface Wired {
  size: () => number;
  stop: () => void;
}

export function wireGame(io: MinimalIO): Wired {
  const mgr = new RoomManager();

  /** Les glissements retenus, par table puis par pièce. Vidés à chaque battement. */
  const drags = new Map<string, Map<number, DragPayload>>();

  /** Envoie l'état à chaque joueur connecté de la table. */
  const push = (room: Room, events: GameEvent[] = []): void => {
    const game = mgr.gameView(room);
    const serverNow = Date.now();
    for (const socketId of mgr.audience(room)) {
      io.to(socketId).emit('sync', { room: mgr.roomView(room, socketId), game, events, serverNow });
    }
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

    socket.on('room:replay', (payload, ack) => {
      guard(ack, () => {
        // `newImage` absent vaut « on garde l'image » : c'est le cas le plus
        // courant — refaire la même photo avec plus de pièces.
        mgr.replay(socket.id, { pieces: payload?.pieces, keepImage: payload?.newImage !== true });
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
     *
     * Rien n'est relayé ici : la position est simplement retenue, et le
     * battement l'enverra. Relayer à la réception paraît plus direct et coûte
     * beaucoup plus cher — huit joueurs qui glissent produisent alors cent
     * soixante messages par seconde au lieu de vingt, pour la même information.
     */
    socket.on('game:drag', (payload) => {
      const found = mgr.locate(socket.id);
      if (!found) return;
      const { room, player } = found;
      if (room.game === null) return;

      const piece = room.game.pieces[payload?.piece ?? -1];
      // On ne retient que ce que ce joueur tient vraiment : sinon n'importe qui
      // pourrait faire danser les pièces des autres sur leur écran.
      if (piece === undefined || room.game.held[piece.group] !== player.id) return;

      let pending = drags.get(room.code);
      if (pending === undefined) {
        pending = new Map();
        drags.set(room.code, pending);
      }
      pending.set(piece.id, { piece: piece.id, x: payload.x, y: payload.y, by: player.id });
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

  /**
   * Le battement des glissements.
   *
   * Vingt fois par seconde, on envoie à chaque table les positions retenues
   * depuis le dernier tour — une seule trame pour toute la salle, quel que
   * soit le nombre de joueurs qui bougent des pièces. Et quand personne ne
   * bouge, il n'envoie rien : une table ouverte toute la journée ne coûte
   * aucun message.
   */
  const beat = setInterval(() => {
    for (const [code, pending] of drags) {
      if (pending.size === 0) continue;
      const room = mgr.getRoom(code);
      if (room === undefined) {
        drags.delete(code);
        continue;
      }
      const frames = [...pending.values()];
      pending.clear();
      for (const socketId of mgr.audience(room)) {
        for (const frame of frames) {
          // Chacun voit bouger les pièces des autres, jamais les siennes :
          // les siennes sont déjà sous son doigt, et les réécrire les ferait
          // sauter d'une trame de retard.
          if (frame.by !== room.players.find((p) => p.socketId === socketId)?.id) {
            io.to(socketId).emit('drag', frame);
          }
        }
      }
    }
  }, DRAG_BEAT_MS);
  beat.unref?.();

  const sweeper = setInterval(() => {
    for (const room of mgr.sweep()) push(room);
  }, SWEEP_MS);
  sweeper.unref?.();

  return {
    size: () => mgr.size(),
    stop: () => {
      clearInterval(beat);
      clearInterval(sweeper);
    },
  };
}
