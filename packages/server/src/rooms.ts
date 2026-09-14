/**
 * Les tables : qui joue, quelle image, où en est le puzzle.
 *
 * Deux choses distinguent ce gestionnaire de ceux des jeux de cartes.
 *
 * **Il tient une image**, quelques centaines de kilooctets, pendant toute la
 * partie. C'est le seul état lourd de la collection. Elle est reçue une fois de
 * l'hôte et redonnée à chaque arrivant : sans elle, un joueur verrait des pièces
 * grises et ne pourrait rien reconstituer.
 *
 * **Il distingue deux natures d'état.** La position d'une pièce lâchée est de la
 * vérité, elle passe par le moteur et se diffuse à tout le monde. Un glissement
 * en cours n'est que du décor : il est relayé tel quel, jamais enregistré, et
 * une perte n'a aucune conséquence. Confondre les deux ferait passer soixante
 * messages par seconde et par joueur dans la machine à états.
 */

import { randomUUID } from 'node:crypto';

import {
  applyAction,
  createGame,
  createSeededRng,
  releaseAll,
  viewFor,
  IllegalActionError,
  MAX_IMAGE_BYTES,
  MAX_PLAYERS,
  RECONNECT_GRACE_MS,
  sanitizeOptions,
  type Action,
  type GameEvent,
  type GameState,
  type PlayerInfo,
  type PuzzleOptions,
  type RoomStatus,
  type RoomView,
} from '@puzzlotom/engine';

/**
 * La graine du mélange, tirée du hasard et non de l'horloge.
 *
 * Elle venait de `Date.now()`, ce qui marche partout sauf là où le jeu tourne :
 * dans un Worker, l'horloge n'avance qu'après une entrée-sortie, et le salon
 * n'en fait aucune. Mesuré contre le Durable Object de production — zéro
 * milliseconde de temps serveur pour neuf secondes de temps réel — deux tables
 * ouvertes dans le même objet recevaient la même graine, donc exactement le
 * même puzzle. Le hasard cryptographique, lui, existe dans les deux hôtes et ne
 * dépend d'aucune horloge.
 *
 * Le moteur reste déterministe : c'est toujours une graine qu'il reçoit, et les
 * tests lui en donnent une fixe.
 */
function seedShuffle(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

/** Codes de table : quatre lettres, sans I ni O qui se lisent 1 et 0. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Les couleurs des joueurs.
 *
 * Elles servent à teinter le curseur et le contour d'une pièce saisie : c'est
 * ainsi qu'on voit ce que fait l'autre sans avoir à lire son nom.
 */
const COLORS = ['#e8613c', '#3d8bd4', '#4caf7d', '#c9a227', '#8f5fb0', '#41808c'];

/** Une table sans personne devant l'écran finit par disparaître. */
const EMPTY_ROOM_TTL_MS = 30 * 60_000;

/**
 * Durée d'un verrou de pièce sans nouvelle du joueur.
 *
 * Un joueur qui saisit une pièce puis ferme son onglet la garderait sinon
 * indéfiniment, et personne d'autre ne pourrait y toucher. Six secondes : plus
 * long qu'un glissement hésitant, plus court qu'une absence.
 */
const HOLD_LEASE_MS = 6_000;

interface Player {
  id: string;
  token: string;
  name: string;
  color: string;
  socketId: string | null;
  isHost: boolean;
  placed: number;
  disconnectedAt: number | null;
}

export interface Room {
  code: string;
  status: RoomStatus;
  options: PuzzleOptions;
  hostId: string;
  players: Player[];
  game: GameState | null;
  /** L'image, encodée. Reçue de l'hôte, redonnée à chaque arrivant. */
  image: string | null;
  imageName: string | null;
  imageRatio: number;
  /** Connexions qui ont déjà reçu l'image de cette table. */
  imageSeenBy: Set<string>;
  /** Dernier signe de vie par verrou, pour l'expiration (R51). */
  heldSince: Record<number, number>;
  touchedAt: number;
}

export interface JoinOutcome {
  playerId: string;
  token: string;
}

export class RoomError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'RoomError';
  }
}

export type Broadcast = (room: Room, events: GameEvent[]) => void;

function randomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function cleanName(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return text.slice(0, 16);
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Map<string, { code: string; playerId: string }>();
  private broadcast: Broadcast = () => undefined;

  onBroadcast(fn: Broadcast): void {
    this.broadcast = fn;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  locate(socketId: string): { room: Room; player: Player } | undefined {
    const session = this.sessions.get(socketId);
    if (!session) return undefined;
    const room = this.rooms.get(session.code);
    if (!room) return undefined;
    const player = room.players.find((entry) => entry.id === session.playerId);
    return player ? { room, player } : undefined;
  }

  createRoom(name: string, options: unknown, socketId: string): { room: Room; join: JoinOutcome } {
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();

    const player: Player = {
      id: randomUUID().slice(0, 12),
      token: randomUUID(),
      name: cleanName(name) || 'Hôte',
      color: COLORS[0] ?? '#e8613c',
      socketId,
      isHost: true,
      placed: 0,
      disconnectedAt: null,
    };

    const room: Room = {
      code,
      status: 'lobby',
      options: sanitizeOptions(options),
      hostId: player.id,
      players: [player],
      game: null,
      image: null,
      imageName: null,
      imageRatio: 1,
      imageSeenBy: new Set(),
      heldSince: {},
      touchedAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.sessions.set(socketId, { code, playerId: player.id });
    return { room, join: { playerId: player.id, token: player.token } };
  }

  joinRoom(code: string, name: string, token: string | undefined, socketId: string): JoinOutcome {
    const room = this.getRoom(code);
    if (room === undefined) throw new RoomError('Aucune table avec ce code');

    // La reprise passe avant tout : le jeton rend sa place à celui qui revient,
    // même si la table est pleine et le puzzle bien avancé.
    if (token !== undefined && token.length > 0) {
      const known = room.players.find((entry) => entry.token === token);
      if (known) {
        known.socketId = socketId;
        known.disconnectedAt = null;
        known.name = cleanName(name) || known.name;
        room.touchedAt = Date.now();
        this.sessions.set(socketId, { code: room.code, playerId: known.id });
        this.broadcast(room, []);
        return { playerId: known.id, token: known.token };
      }
    }

    if (room.players.length >= MAX_PLAYERS) throw new RoomError('Cette table est complète');

    const taken = new Set(room.players.map((entry) => entry.color));
    const player: Player = {
      id: randomUUID().slice(0, 12),
      token: randomUUID(),
      name: cleanName(name) || `Joueur ${String(room.players.length + 1)}`,
      color: COLORS.find((color) => !taken.has(color)) ?? '#8f5fb0',
      socketId,
      isHost: false,
      placed: 0,
      disconnectedAt: null,
    };
    room.players.push(player);
    room.touchedAt = Date.now();
    this.sessions.set(socketId, { code: room.code, playerId: player.id });
    this.broadcast(room, []);
    return { playerId: player.id, token: player.token };
  }

  setOptions(socketId: string, options: unknown): void {
    const found = this.locate(socketId);
    if (!found) throw new RoomError('Vous n’êtes à aucune table');
    if (found.player.id !== found.room.hostId) throw new RoomError('Seul l’hôte règle la table');
    if (found.room.status !== 'lobby') throw new RoomError('Le puzzle a commencé');
    found.room.options = sanitizeOptions(options);
    this.broadcast(found.room, []);
  }

  /**
   * L'image de la table.
   *
   * Refusée une fois le puzzle commencé : changer l'image en cours de partie
   * reviendrait à remplacer les pièces sous les mains des joueurs, alors que
   * leurs positions et leurs groupes, eux, ne changeraient pas.
   */
  setImage(socketId: string, data: string, name: string, ratio: number): void {
    const found = this.locate(socketId);
    if (!found) throw new RoomError('Vous n’êtes à aucune table');
    if (found.player.id !== found.room.hostId) throw new RoomError('Seul l’hôte choisit l’image');
    if (found.room.status !== 'lobby') throw new RoomError('Le puzzle a commencé');

    if (typeof data !== 'string' || !data.startsWith('data:image/')) {
      throw new RoomError('Ce n’est pas une image');
    }
    if (data.length > MAX_IMAGE_BYTES) {
      throw new RoomError('Cette image est trop lourde, même après compression');
    }
    if (!Number.isFinite(ratio) || ratio <= 0) throw new RoomError('Format d’image invalide');

    found.room.image = data;
    found.room.imageName = cleanName(name) || 'image';
    found.room.imageRatio = ratio;
    // Une nouvelle image doit repartir vers tout le monde, y compris ceux
    // qui avaient déjà reçu la précédente.
    found.room.imageSeenBy = new Set();
    found.room.touchedAt = Date.now();
    this.broadcast(found.room, []);
  }

  start(socketId: string): void {
    const found = this.locate(socketId);
    if (!found) throw new RoomError('Vous n’êtes à aucune table');
    const { room, player } = found;
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte lance le puzzle');
    if (room.status === 'playing') throw new RoomError('Le puzzle a déjà commencé');
    if (room.image === null) throw new RoomError('Il faut d’abord choisir une image');

    const { state } = createGame(
      { options: room.options, ratio: room.imageRatio, now: Date.now() },
      createSeededRng(seedShuffle()),
    );
    room.game = state;
    room.status = 'playing';
    room.heldSince = {};
    room.touchedAt = Date.now();
    this.broadcast(room, []);
  }

  /**
   * Relance la même table sans la détruire.
   *
   * « Nouvelle table » était la seule sortie de la fin de partie, et elle
   * détruisait la place : impossible de refaire la même image avec plus de
   * pièces, impossible de relancer avec les mêmes joueurs — chacun devait
   * revenir à l'accueil et se retrouver par un nouveau code.
   *
   * Ici, les joueurs restent, les scores repartent à zéro (c'est une nouvelle
   * partie, pas une suite), et l'image reste sauf si on en redemande une. Avec
   * l'image, la table repart directement en jeu ; sans elle, elle repasse au
   * salon, où l'hôte en dépose une autre.
   */
  replay(socketId: string, options: { pieces?: unknown; keepImage: boolean }): void {
    const found = this.locate(socketId);
    if (!found) throw new RoomError('Vous n’êtes à aucune table');
    const { room, player } = found;
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte relance la table');
    if (room.status !== 'finished') throw new RoomError('Le puzzle n’est pas terminé');

    for (const entry of room.players) entry.placed = 0;
    room.heldSince = {};

    if (!options.keepImage) {
      room.image = null;
      room.imageName = null;
      room.imageRatio = 1;
      room.imageSeenBy = new Set();
    }
    if (options.pieces !== undefined) {
      room.options = sanitizeOptions({ ...room.options, pieces: options.pieces });
    }

    if (options.keepImage && room.image !== null) {
      const { state } = createGame(
        { options: room.options, ratio: room.imageRatio, now: Date.now() },
        createSeededRng(seedShuffle()),
      );
      room.game = state;
      room.status = 'playing';
    } else {
      room.game = null;
      room.status = 'lobby';
    }
    room.touchedAt = Date.now();
    this.broadcast(room, []);
  }

  /** Une action de jeu, passée au moteur au nom de son auteur. */
  act(socketId: string, action: Action): void {
    const found = this.locate(socketId);
    if (!found) throw new RoomError('Vous n’êtes à aucune table');
    const { room, player } = found;
    if (room.game === null) throw new RoomError('Le puzzle n’a pas commencé');

    this.expireHolds(room);

    try {
      const { state, events } = applyAction(room.game, action, player.id, Date.now());
      room.game = state;
      room.touchedAt = Date.now();

      // Le verrou est renouvelé à chaque geste : c'est ce qui distingue un
      // joueur qui réfléchit d'un joueur qui est parti.
      const piece = state.pieces[action.piece];
      if (piece !== undefined) room.heldSince[piece.group] = Date.now();

      for (const event of events) {
        if (event.type === 'placed') player.placed += event.pieces.length;
      }
      if (state.finishedAt !== null && room.status === 'playing') room.status = 'finished';

      this.broadcast(room, events);
    } catch (error) {
      if (error instanceof IllegalActionError) throw new RoomError(error.message, error.code);
      throw error;
    }
  }

  /**
   * Les verrous oubliés.
   *
   * Un joueur qui saisit une pièce puis ferme son onglet la garderait pour
   * toujours. On rend donc toute pièce dont le porteur n'a plus donné signe de
   * vie depuis le bail — sans la déplacer : elle reste où il l'a laissée.
   */
  private expireHolds(room: Room): void {
    if (room.game === null) return;
    const now = Date.now();
    const held: Record<number, string> = {};
    for (const [group, holder] of Object.entries(room.game.held)) {
      const since = room.heldSince[Number(group)] ?? 0;
      if (now - since < HOLD_LEASE_MS) held[Number(group)] = holder;
      else delete room.heldSince[Number(group)];
    }
    room.game = { ...room.game, held };
  }

  disconnect(socketId: string): Room | undefined {
    const found = this.locate(socketId);
    this.sessions.delete(socketId);
    if (!found) return undefined;
    const { room, player } = found;

    player.socketId = null;
    player.disconnectedAt = Date.now();
    // Ce qu'il tenait redevient libre, là où il l'a laissé.
    if (room.game !== null) room.game = releaseAll(room.game, player.id);
    return room;
  }

  leave(socketId: string): Room | undefined {
    const found = this.locate(socketId);
    this.sessions.delete(socketId);
    if (!found) return undefined;
    const { room, player } = found;

    if (room.game !== null) room.game = releaseAll(room.game, player.id);
    room.players = room.players.filter((entry) => entry !== player);
    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return undefined;
    }
    if (room.hostId === player.id) {
      const next = room.players[0];
      if (next) {
        room.hostId = next.id;
        next.isHost = true;
      }
    }
    return room;
  }

  /** Ménage périodique : les absents de longue date et les tables mortes. */
  sweep(now = Date.now()): Room[] {
    const changed: Room[] = [];
    for (const room of [...this.rooms.values()]) {
      const before = room.players.length;
      room.players = room.players.filter(
        (player) =>
          player.socketId !== null ||
          player.disconnectedAt === null ||
          now - player.disconnectedAt < RECONNECT_GRACE_MS,
      );
      if (room.players.length !== before) changed.push(room);

      const empty = room.players.every((player) => player.socketId === null);
      if (empty && now - room.touchedAt > EMPTY_ROOM_TTL_MS) this.rooms.delete(room.code);
    }
    return changed;
  }

  roomView(room: Room, forSocketId?: string): RoomView {
    const players: PlayerInfo[] = room.players.map((player) => ({
      id: player.id,
      name: player.name,
      connected: player.socketId !== null,
      isHost: player.id === room.hostId,
      color: player.color,
      placed: player.placed,
    }));

    // L'image ne repart que vers qui ne l'a pas encore : `protocol.ts`
    // promet « envoyée une seule fois par destinataire », et c'est elle qui
    // pesait 58 Kio à chaque `sync` tant que rien ne s'en souvenait
    // (audit, P1).
    let image = room.image;
    if (forSocketId !== undefined) {
      if (room.imageSeenBy.has(forSocketId)) {
        image = null;
      } else if (room.image !== null) {
        room.imageSeenBy.add(forSocketId);
      }
    }

    return {
      code: room.code,
      status: room.status,
      options: { ...room.options },
      hostId: room.hostId,
      players,
      image,
      imageName: room.imageName,
      reconnectGraceMs: RECONNECT_GRACE_MS,
    };
  }

  gameView(room: Room) {
    return room.game === null ? null : viewFor(room.game);
  }

  audience(room: Room): string[] {
    return room.players
      .map((player) => player.socketId)
      .filter((id): id is string => id !== null);
  }

  size(): number {
    return this.rooms.size;
  }
}
