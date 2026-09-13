/**
 * Contrat réseau entre le client et le serveur.
 *
 * Deux choses distinguent ce protocole de ceux des jeux de cartes de la maison.
 *
 * **Il transporte une image.** C'est le seul message lourd de toute la
 * collection : quelques centaines de kilooctets, une fois par table. Elle est
 * redimensionnée et compressée par le client avant l'envoi, et le serveur la
 * garde en mémoire le temps de la partie pour la donner à ceux qui arrivent
 * après. Une limite dure la protège (R60).
 *
 * **Il diffuse des mouvements continus.** Un joueur qui glisse une pièce produit
 * soixante positions par seconde ; les envoyer toutes saturerait le canal pour
 * un gain invisible. Le client n'en émet donc qu'une toutes les cinquante
 * millisecondes, et le serveur les relaie sans les enregistrer : seul le lâcher
 * fait autorité (R52).
 */

import type { Action, GameEvent, PieceCount, PuzzleOptions } from './types.js';
import type { GameView } from './views.js';

export const SOCKET_PATH_STANDALONE = '/socket.io';
export const SOCKET_PATH_FUNCTIONS = '/api/socket';

/** Chemin du canal WebSocket natif, distinct de celui de Socket.IO. */
export const CHANNEL_PATH = '/ws';

export function socketPathFor(env: { VERCEL?: string | undefined }): string {
  return env.VERCEL ? SOCKET_PATH_FUNCTIONS : SOCKET_PATH_STANDALONE;
}

/** Une table de puzzle : de un à six joueurs. Seul se joue très bien. */
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 6;

/**
 * Poids maximal d'une image, après compression par le client.
 *
 * Un mégaoctet et demi laisse passer une photo de deux mille pixels de large en
 * WebP de bonne qualité, et refuse un fichier brut d'appareil photo. Le client
 * vise beaucoup plus bas — voir `lib/image.ts` — cette limite n'est là que pour
 * ce qui échapperait à la compression.
 */
export const MAX_IMAGE_BYTES = 1_500_000;

/** Cadence maximale d'un glissement diffusé, en millisecondes. */
export const MOVE_THROTTLE_MS = 50;

/** Délai de reconnexion avant qu'une place ne soit rendue. */
export const RECONNECT_GRACE_MS = 60_000;

export type Ack<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface PlayerInfo {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  /** Couleur du joueur, pour son curseur et ses pièces saisies. */
  color: string;
  /** Nombre de pièces posées par ce joueur, pour la fierté et rien d'autre. */
  placed: number;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  options: PuzzleOptions;
  hostId: string;
  players: PlayerInfo[];
  /**
   * L'image de la table, en données encodées.
   *
   * `null` tant que l'hôte n'en a pas choisi. Envoyée une seule fois par
   * destinataire : le client la garde et ne la redemande pas.
   */
  image: string | null;
  /** Nom du fichier d'origine, pour l'afficher au salon. Jamais un chemin. */
  imageName: string | null;
  reconnectGraceMs: number;
}

export interface SyncPayload {
  room: RoomView;
  /** Vue complète, envoyée à l'arrivée et après une reconnexion. */
  game: GameView | null;
  /** Évènements depuis le dernier message. Le client les applique lui-même. */
  events: GameEvent[];
  serverNow: number;
}

/** Un glissement en cours, relayé sans être enregistré (R52). */
export interface DragPayload {
  piece: number;
  x: number;
  y: number;
  by: string;
}

export interface NoticePayload {
  message: string;
  tone: 'info' | 'error';
  code?: string;
}

export interface JoinResult {
  code: string;
  playerId: string;
  token: string;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { name: string; options?: unknown },
    ack: (result: Ack<JoinResult>) => void,
  ) => void;
  'room:join': (
    payload: { code: string; name: string; token?: string },
    ack: (result: Ack<JoinResult>) => void,
  ) => void;
  'room:options': (payload: { options: unknown }, ack: (result: Ack<null>) => void) => void;
  /**
   * L'image de la table.
   *
   * Réservée à l'hôte, et refusée une fois la partie lancée : changer l'image
   * en cours de puzzle reviendrait à changer les pièces sous les mains.
   */
  'room:image': (
    payload: { data: string; name: string; ratio: number },
    ack: (result: Ack<null>) => void,
  ) => void;
  'room:start': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  /**
   * Rejoue sur la même table : mêmes joueurs, nouvelle donne.
   *
   * Réservé à l'hôte, et seulement une fois le puzzle terminé. `newImage`
   * renvoie la table au salon pour en déposer une autre ; sans lui, elle
   * repart aussitôt sur la même image.
   */
  'room:replay': (
    payload: { pieces?: PieceCount; newImage?: boolean },
    ack: (result: Ack<null>) => void,
  ) => void;
  'room:leave': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  /** Une action de jeu : saisir, déplacer, lâcher, tourner, relâcher. */
  'game:act': (payload: { action: Action }, ack: (result: Ack<null>) => void) => void;
  /** Un glissement en cours. Sans accusé : c'est du décor, pas de la vérité. */
  'game:drag': (payload: { piece: number; x: number; y: number }) => void;
}

export interface ServerToClientEvents {
  sync: (payload: SyncPayload) => void;
  drag: (payload: DragPayload) => void;
  notice: (payload: NoticePayload) => void;
}
