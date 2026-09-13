import { applyAction, createGame, homeOf, sanitizeOptions } from './game.js';
import { createSeededRng } from './rng.js';
import type { GameState, PuzzleOptions } from './types.js';

export interface SolveReport {
  pieces: number;
  actions: number;
}

/**
 * Résout un puzzle du premier au dernier morceau, dans l'ordre de la
 * grille.
 *
 * Ce n'est pas un joueur : il n'y a ni recherche, ni erreur, ni hésitation.
 * C'est le plancher mécanique du jeu — le nombre de gestes qu'imposent les
 * règles, quelle que soit l'habileté de qui joue. La vraie durée d'une
 * partie s'obtient en multipliant ce plancher par un temps de recherche
 * par pièce (assumé, documenté dans `simulate.test.ts`) : le moteur ne
 * mesure pas le temps humain, seul un joueur le peut.
 */
export function solveDefault(options: Partial<PuzzleOptions>, seed: number, now = 0): SolveReport {
  const clean = sanitizeOptions(options);
  let state: GameState = createGame({ options: clean, ratio: 1, now }, createSeededRng(seed)).state;
  let actions = 0;
  for (let id = 0; id < state.pieces.length; id += 1) {
    const piece = state.pieces[id];
    if (piece === undefined || piece.placed) continue;
    state = applyAction(state, { type: 'grab', piece: id }, 'solveur').state;
    actions += 1;
    const target = homeOf(piece, state.grid);
    state = applyAction(state, { type: 'drop', piece: id, to: target }, 'solveur', now).state;
    actions += 1;
  }
  return { pieces: state.pieces.length, actions };
}
