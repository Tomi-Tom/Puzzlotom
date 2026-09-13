/** Les actions du joueur : le seul chemin du client vers le serveur. */

import { MOVE_THROTTLE_MS, type Action, type JoinResult, type PuzzleOptions } from '@puzzlotom/engine';

import { forgetToken, loadToken, saveName, saveToken } from './identity.js';
import { goHome, goToTable } from './router.js';
import { ensureConnected, request, socket } from './socket.js';
import { useStore } from './store.js';

async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
  try {
    return await task();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Action impossible';
    useStore.getState().pushNotice(message, 'error');
    return undefined;
  }
}

export async function createTable(name: string, options: PuzzleOptions): Promise<void> {
  saveName(name);
  ensureConnected();
  const result = await run(() => request<'room:create', JoinResult>('room:create', { name, options }));
  if (result === undefined) return;
  saveToken(result.code, result.token);
  useStore.getState().setPlayerId(result.playerId);
  goToTable(result.code);
}

export async function joinTable(code: string, name: string): Promise<void> {
  saveName(name);
  ensureConnected();
  const normalized = code.trim().toUpperCase();
  const token = loadToken(normalized);
  const result = await run(() =>
    request<'room:join', JoinResult>('room:join', {
      code: normalized,
      name,
      ...(token === undefined ? {} : { token }),
    }),
  );
  if (result === undefined) return;
  saveToken(result.code, result.token);
  useStore.getState().setPlayerId(result.playerId);
  goToTable(result.code);
}

export const updateOptions = (options: Partial<PuzzleOptions>) => {
  const current = useStore.getState().room?.options;
  if (current === undefined) return Promise.resolve(undefined);
  return run(() =>
    request<'room:options', null>('room:options', { options: { ...current, ...options } }),
  );
};

export const sendImage = (data: string, name: string, ratio: number) =>
  run(() => request<'room:image', null>('room:image', { data, name, ratio }));

export const startGame = () => run(() => request<'room:start', null>('room:start', {}));

/**
 * Rejouer sans détruire la table.
 *
 * `newImage` renvoie au salon pour en déposer une autre ; sans lui, la table
 * repart aussitôt sur la même image, avec le nombre de pièces demandé.
 */
export const replayTable = (options: { pieces?: PuzzleOptions['pieces']; newImage?: boolean }) =>
  run(() => request<'room:replay', null>('room:replay', options));

export async function leaveTable(): Promise<void> {
  const code = useStore.getState().room?.code;
  await run(() => request<'room:leave', null>('room:leave', {}));
  if (code !== undefined) forgetToken(code);
  useStore.getState().reset();
  goHome();
}

/* ------------------------------------------------------------------ */
/* Le jeu                                                              */
/* ------------------------------------------------------------------ */

/**
 * Une action de jeu.
 *
 * Sans accusé attendu : le geste a déjà eu lieu à l'écran, et l'attendre
 * ajouterait un aller-retour à chaque pièce posée. Un refus revient par un
 * `sync` qui remet la pièce où elle était, ce qui n'arrive que si quelqu'un
 * d'autre l'avait attrapée dans le même dixième de seconde.
 */
export function act(action: Action): void {
  const emit = socket.emit.bind(socket) as (
    name: 'game:act',
    data: { action: Action },
    ack: (result: { ok: boolean; error?: string }) => void,
  ) => void;

  emit('game:act', { action }, (result) => {
    if (!result.ok && result.error !== undefined) {
      useStore.getState().pushNotice(result.error, 'error');
    }
  });
}

/**
 * Un glissement en cours, envoyé au compte-gouttes.
 *
 * Un doigt qui traîne une pièce produit soixante positions par seconde. Les
 * envoyer toutes n'apporterait rien : l'œil ne distingue pas vingt images par
 * seconde de soixante sur un objet qui glisse, et le canal, lui, fait la
 * différence. On garde donc une position toutes les cinquante millisecondes, et
 * la dernière est toujours envoyée par le lâcher, qui lui est exact.
 */
let lastDrag = 0;

export function drag(piece: number, x: number, y: number): void {
  const now = Date.now();
  if (now - lastDrag < MOVE_THROTTLE_MS) return;
  lastDrag = now;
  const emit = socket.emit.bind(socket) as (
    name: 'game:drag',
    data: { piece: number; x: number; y: number },
  ) => void;
  emit('game:drag', { piece, x, y });
}
