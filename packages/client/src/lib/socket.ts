/**
 * La connexion, et le seul endroit du client qui parle au serveur.
 *
 * Un piège a déjà coûté cher dans un jeu voisin, et il ne coûtera pas deux
 * fois : `socket.emit` détaché de son socket échoue silencieusement à chaque
 * appel, parce qu'il lit `this._opts`. On le lie donc systématiquement.
 */

import { io, type Socket } from 'socket.io-client';

import {
  Channel,
  CHANNEL_PATH,
  MAX_IMAGE_BYTES,
  SOCKET_PATH_FUNCTIONS,
  SOCKET_PATH_STANDALONE,
  setMaxFrameBytes,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketLike,
} from '@puzzlotom/engine';

/**
 * Un `sync` porte l'image de la table : il faut lui faire de la place.
 *
 * Le cadrage refuse **avant analyse** tout message de plus de 16 Kio, et il le
 * fait sans bruit — c'est voulu pour un message illisible, cela ne l'est pas
 * pour le seul message lourd du jeu. Le serveur autonome et le Worker relèvent
 * cette limite (`app.ts`, `worker/src/index.ts`) ; le client la relève ici, du
 * même chiffre et pour la même raison. Sans cela, l'image n'arrive jamais en
 * production : pas d'aperçu au salon, et la partie ne démarre pas.
 */
setMaxFrameBytes(MAX_IMAGE_BYTES + 64 * 1024);

/**
 * L'adresse du canal WebSocket natif, s'il doit remplacer Socket.IO.
 *
 * Renseignée, le socket vise un Durable Object : une seule instance pour tout
 * le monde, et aucune connexion bornée dans le temps — ce qui retire au passage
 * la raison d'être du `autoConnect: false` ci-dessous.
 */
const CHANNEL_URL = (import.meta.env.VITE_CHANNEL_URL ?? '') as string;

/** Adapte le `WebSocket` du navigateur à ce que le canal attend. */
function adapt(url: string): SocketLike {
  const raw = new WebSocket(url);
  const like: SocketLike = {
    send: (data) => {
      raw.send(data);
    },
    close: () => {
      raw.close();
    },
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
  };
  raw.onopen = () => like.onopen?.();
  raw.onclose = () => like.onclose?.();
  raw.onerror = () => like.onerror?.();
  raw.onmessage = (event: MessageEvent) => {
    like.onmessage?.({ data: String(event.data) });
  };
  return like;
}

/** Le navigateur exige un schéma WebSocket : `https` devient `wss`. */
function absolute(base: string): string {
  const url = new URL(base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = CHANNEL_PATH;
  return url.toString();
}

// Fermé au départ, comme Socket.IO ici : c'est `ensureConnected` qui ouvre.
const native =
  CHANNEL_URL === '' ? null : new Channel(() => adapt(absolute(CHANNEL_URL)), undefined, false);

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
const legacy: GameSocket | null =
  native === null
    ? io({
        path: PATH,
        transports: ['websocket'],
        autoConnect: false,
        reconnectionDelay: 250,
        reconnectionDelayMax: 3_000,
      })
    : null;

/** La connexion, quel que soit le transport : même surface pour l'application. */
export const socket = (native ?? legacy) as unknown as GameSocket;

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
  if (native !== null) {
    return native.request<T>(event as string, payload).catch((error: unknown) => {
      // Le canal rejette avec un `Error` qui porte le code ; l'écran attend un
      // `RequestError`, et c'est le code qui lui dit comment réagir.
      const carried = error as Error & { code?: string };
      throw new RequestError(carried.message, carried.code);
    });
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new RequestError('Le serveur ne répond pas')), ACK_TIMEOUT_MS);
    // La liaison au receveur est indispensable : une méthode détachée de son
    // socket échoue sur chaque appel, silencieusement.
    const io_ = legacy as GameSocket;
    const emit = io_.emit.bind(io_) as (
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
