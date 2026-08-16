/**
 * La connexion, et le seul endroit du client qui parle au serveur.
 *
 * Un piège a déjà coûté cher dans un jeu voisin, et il ne coûtera pas deux
 * fois : `socket.emit` détaché de son socket échoue silencieusement à chaque
 * appel, parce qu'il lit `this._opts`. On le lie donc systématiquement.
 */

import { io, type Socket } from 'socket.io-client';

import {
  SOCKET_PATH_FUNCTIONS,
  SOCKET_PATH_STANDALONE,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@puzzlotom/engine';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Le chemin du canal.
 *
 * En développement, Vite relaie `/socket.io` vers le serveur local. En
 * production sur Vercel, la fonction ne reçoit que ce qui vise sa propre route,
 * d'où le chemin injecté à la construction.
 */
const PATH = import.meta.env.VITE_SOCKET_PATH === SOCKET_PATH_FUNCTIONS
  ? SOCKET_PATH_FUNCTIONS
  : SOCKET_PATH_STANDALONE;

/**
 * Le socket, et deux réglages qui règlent des symptômes bien réels.
 *
 * **WebSocket seul, pas de repli en long-polling.** En polling, chaque requête
 * est une requête HTTP indépendante, et un hébergement en fonctions peut
 * l'envoyer à un autre processus que le précédent — qui ne connaît pas la
 * session. Le client se voit alors refuser sa propre connexion et repart en
 * boucle : c'étaient les coupures inexpliquées, y compris sur le menu où l'on
 * ne joue pas encore.
 *
 * **Aucune connexion tant qu'on n'en a pas besoin.** Se connecter au chargement
 * ouvre un canal qu'on n'utilise pas avant d'avoir cliqué, et qui se fait
 * couper au bout de cinq minutes par le plafond d'invocation. On paie alors une
 * bannière « connexion perdue » sur un écran d'accueil qui n'a rien à
 * transmettre. Le socket s'ouvre à la première action de table.
 */
export const socket: GameSocket = io({
  path: PATH,
  transports: ['websocket'],
  autoConnect: false,
  reconnectionDelay: 250,
  reconnectionDelayMax: 3_000,
});

/** Ouvre la connexion si elle ne l'est pas déjà. */
export function ensureConnected(): void {
  if (!socket.connected) socket.connect();
}

/** Au-delà, on considère que le serveur ne répondra plus. */
export const ACK_TIMEOUT_MS = 8_000;

/** Une erreur qui porte le code du refus, pour que l'écran puisse réagir. */
export class RequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'RequestError';
  }
}

/**
 * Émet et attend l'accusé, en rejetant sur refus comme sur silence.
 *
 * Un accusé qui n'arrive jamais doit rejeter lui aussi : sans cela, un bouton
 * reste mort sans que rien ne l'explique.
 */
export function request<E extends keyof ClientToServerEvents, T>(
  event: E,
  payload: unknown,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new RequestError('Le serveur ne répond pas')), ACK_TIMEOUT_MS);
    // La liaison au receveur est indispensable : une méthode détachée de son
    // socket échoue sur chaque appel, silencieusement.
    const emit = socket.emit.bind(socket) as (
      name: E,
      data: unknown,
      ack: (result: Ack<T>) => void,
    ) => void;

    emit(event, payload, (result) => {
      clearTimeout(timer);
      if (result.ok) resolve(result.data);
      else reject(new RequestError(result.error, result.code));
    });
  });
}
