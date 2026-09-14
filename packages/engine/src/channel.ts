/**
 * Le canal temps réel, côté client.
 *
 * Reprend ce que Socket.IO rendait invisible : corréler une réponse à sa
 * demande, prévenir qui écoute, et se rouvrir tout seul après une coupure. Le
 * WebSocket natif, lui, existe partout — y compris là où aucune durée maximale
 * n'est imposée à une connexion.
 *
 * La fabrique de socket et l'horloge sont injectées : le canal se teste ainsi
 * entièrement sans réseau, et ne dépend d'aucun hôte.
 */

import type { Ack } from './protocol.js';
import { decodeServerFrame, encodeFrame } from './transport.js';

/**
 * Ce que le canal attend d'une horloge.
 *
 * Le moteur n'a le droit de dépendre d'aucun hôte : ni DOM, ni Node. Les
 * minuteries sont donc décrites ici et lues sur l'objet global au moment de
 * s'en servir — jamais capturées au chargement, sans quoi une horloge simulée
 * installée plus tard resterait sans effet.
 */
export type TimerHandle = unknown;

export interface Timers {
  set: (run: () => void, delay: number) => TimerHandle;
  clear: (handle: TimerHandle) => void;
}

interface TimerHost {
  setTimeout?: (run: () => void, delay: number) => TimerHandle;
  clearTimeout?: (handle: TimerHandle) => void;
}

/** L'horloge de l'hôte, quelle qu'elle soit : navigateur, Node ou Worker. */
export const hostTimers: Timers = {
  set: (run, delay) => (globalThis as TimerHost).setTimeout?.(run, delay),
  clear: (handle) => {
    (globalThis as TimerHost).clearTimeout?.(handle);
  },
};

/** Ce que le canal attend d'un WebSocket, et rien de plus. */
export interface SocketLike {
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
}

/** Au-delà, on considère que le serveur ne répondra plus. */
export const ACK_TIMEOUT_MS = 8_000;

/**
 * Attente entre deux tentatives de reconnexion.
 *
 * On double à chaque échec, jusqu'à un plafond : une coupure d'une heure ne
 * doit pas produire des milliers de tentatives, et une coupure d'une seconde ne
 * doit pas se faire attendre.
 */
const RETRY_MIN_MS = 500;
const RETRY_MAX_MS = 10_000;

interface Pending {
  resolve: (value: never) => void;
  reject: (reason: Error) => void;
  timer: TimerHandle;
}

type Listener = (payload: never) => void;

export class Channel {
  private socket: SocketLike | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  /** Les demandes émises avant l'ouverture, dans l'ordre où elles sont venues. */
  private readonly outbox: { id: number; frame: string }[] = [];
  private readonly listeners = new Map<string, Set<Listener>>();
  private retryMs = RETRY_MIN_MS;
  private retryTimer: TimerHandle | null = null;
  private stopped = false;

  /** Vrai entre l'ouverture effective et la coupure. */
  connected = false;

  /**
   * `autoConnect` à faux laisse le canal fermé jusqu'au premier `connect`.
   *
   * Certains jeux n'ouvrent la connexion qu'à la première action de table : sur
   * l'écran d'accueil il n'y a rien à transmettre, et un canal ouvert pour rien
   * n'apporte que des bannières de coupure.
   */
  constructor(
    private readonly open: () => SocketLike,
    private readonly timers: Timers = hostTimers,
    autoConnect = true,
  ) {
    if (autoConnect) this.connectSocket();
    else this.stopped = true;
  }

  // ── écoute ─────────────────────────────────────────────────────────────

  on(event: string, handler: (payload: never) => void): void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(handler);
    this.listeners.set(event, set);
  }

  off(event: string, handler: (payload: never) => void): void {
    this.listeners.get(event)?.delete(handler);
  }

  /** Prévient les auditeurs locaux. Rien à voir avec l'émission réseau. */
  private fire(event: string, payload?: unknown): void {
    for (const handler of this.listeners.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  }

  // ── demandes ───────────────────────────────────────────────────────────

  /**
   * Émet une demande et attend l'accusé du serveur.
   *
   * Rejette dans trois cas, et il faut les trois : refus métier, silence
   * prolongé, et coupure de la connexion. Sans le troisième, un bouton
   * resterait bloqué jusqu'au délai de garde à chaque reconnexion.
   *
   * **Une demande faite pendant l'ouverture attend l'ouverture.** Un écran
   * demande la connexion puis, dans la foulée, crée sa table : entre les deux
   * il y a un aller-retour réseau, et refuser net pendant ce temps rendrait
   * « Pas de connexion au serveur » à chaque première table. Le délai de garde
   * court déjà : un socket qui ne s'ouvre jamais rejette de lui-même.
   */
  request<T>(event: string, payload: unknown): Promise<T> {
    if (this.socket === null && this.stopped) {
      return Promise.reject(new Error('Pas de connexion au serveur'));
    }

    const id = this.nextId;
    this.nextId += 1;

    return new Promise<T>((resolve, reject) => {
      const timer = this.timers.set(() => {
        this.pending.delete(id);
        this.drop(id);
        reject(new Error('Le serveur ne répond pas'));
      }, ACK_TIMEOUT_MS);

      this.pending.set(id, { resolve: resolve as (value: never) => void, reject, timer });

      const frame = encodeFrame({ t: 'req', id, e: event, d: payload });
      if (this.socket !== null && this.connected) this.socket.send(frame);
      else this.outbox.push({ id, frame });
    });
  }

  /**
   * Émet sans attendre de réponse.
   *
   * Certains messages n'ont pas d'accusé et n'en veulent pas : une position de
   * glissement, par exemple, dont la perte n'a aucune conséquence puisque la
   * suivante arrive vingt fois par seconde. Le serveur répondra quand même,
   * sous un numéro que personne n'attend — et le canal l'ignorera.
   */
  emit(event: string, payload: unknown): void {
    if (!this.socket || !this.connected) return;
    this.socket.send(encodeFrame({ t: 'req', id: 0, e: event, d: payload }));
  }

  /**
   * Coupe volontairement, sans rouvrir toute seule.
   *
   * Reprend la sémantique de Socket.IO : après `disconnect`, plus aucune
   * tentative tant qu'on n'a pas rappelé `connect`.
   */
  disconnect(): void {
    this.stopped = true;
    if (this.retryTimer !== null) this.timers.clear(this.retryTimer);
    this.retryTimer = null;
    this.socket?.close();
    this.socket = null;
    this.abortPending('Connexion fermée');
    if (this.connected) {
      this.connected = false;
      this.fire('disconnect');
    }
  }

  /** Rouvre après une coupure demandée, et réarme les reconnexions. */
  connect(): void {
    if (this.socket !== null) return;
    this.stopped = false;
    this.retryMs = RETRY_MIN_MS;
    this.connectSocket();
  }

  /** Ferme pour de bon : aucune reconnexion ne sera tentée. */
  close(): void {
    this.disconnect();
  }

  // ── plomberie ──────────────────────────────────────────────────────────

  private connectSocket(): void {
    if (this.stopped) return;
    const socket = this.open();
    this.socket = socket;

    socket.onopen = () => {
      this.connected = true;
      this.retryMs = RETRY_MIN_MS;
      // Ce qui attendait l'ouverture part d'abord : l'écran qui a demandé la
      // connexion puis sa table doit voir sa table, pas un refus.
      const attente = this.outbox.splice(0, this.outbox.length);
      for (const { frame } of attente) socket.send(frame);
      this.fire('connect');
    };

    socket.onmessage = (event) => {
      this.receive(event.data);
    };

    socket.onclose = () => {
      const wasConnected = this.connected;
      this.connected = false;
      this.socket = null;
      // Ce qui était en vol décrit une réponse qui n'arrivera jamais.
      this.abortPending('Connexion perdue');
      if (wasConnected) this.fire('disconnect');
      this.scheduleRetry();
    };

    socket.onerror = () => {
      // Rien à faire : la fermeture suit, et c'est elle qui décide.
    };
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    this.retryTimer = this.timers.set(() => {
      this.retryTimer = null;
      this.connectSocket();
    }, wait);
  }

  private receive(raw: unknown): void {
    const frame = decodeServerFrame(raw);
    // Un message illisible est ignoré : il ne doit ni casser la partie en
    // cours, ni faire tomber la connexion sur laquelle elle repose.
    if (!frame) return;

    if (frame.t === 'ev') {
      this.fire(frame.e, frame.d);
      return;
    }

    const waiting = this.pending.get(frame.id);
    if (!waiting) return;
    this.pending.delete(frame.id);
    this.timers.clear(waiting.timer);
    settle(waiting, frame.r);
  }

  /** Retire une demande de la file d'attente : plus personne ne l'attend. */
  private drop(id: number): void {
    const index = this.outbox.findIndex((entry) => entry.id === id);
    if (index >= 0) this.outbox.splice(index, 1);
  }

  private abortPending(reason: string): void {
    const waiting = [...this.pending.values()];
    this.pending.clear();
    this.outbox.length = 0;
    for (const entry of waiting) {
      this.timers.clear(entry.timer);
      entry.reject(new Error(reason));
    }
  }
}

/**
 * Résout ou rejette, en conservant le code du refus.
 *
 * Certains jeux distinguent leurs refus par un code — « trop court », qui se
 * corrige sur place, de « mot inconnu », qui demande autre chose. Le perdre en
 * route reviendrait à afficher le même message dans les deux cas.
 */
function settle(waiting: Pending, result: Ack<unknown>): void {
  if (result.ok) {
    waiting.resolve(result.data as never);
    return;
  }
  const error: Error & { code?: string } = new Error(result.error);
  const code = (result as { code?: unknown }).code;
  if (typeof code === 'string') error.code = code;
  waiting.reject(error);
}
