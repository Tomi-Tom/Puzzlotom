/**
 * La vue d'un joueur.
 *
 * Contrairement aux jeux de cartes de la collection, il n'y a **rien à cacher**
 * dans un puzzle : tout le monde voit les mêmes pièces sur le même plateau,
 * c'est le principe même du jeu à plusieurs. La vue existe donc pour une autre
 * raison — la taille.
 *
 * Un puzzle de cinq cents pièces, c'est cinq cents positions. Diffusé en entier
 * à chaque déplacement, cela ferait des dizaines de kilooctets par seconde et
 * par joueur. La vue complète n'est donc envoyée qu'à l'arrivée ; ensuite, seuls
 * les évènements circulent, et le client applique les mouvements lui-même.
 */

import type { GameState, Grid, Piece, PuzzleOptions } from './types.js';

/** Une pièce, telle qu'elle part sur le réseau. */
export interface PieceView {
  id: number;
  col: number;
  row: number;
  edges: Piece['edges'];
  at: Piece['at'];
  group: number;
  placed: boolean;
  turn: Piece['turn'];
  /** L'identifiant du joueur qui la tient, `null` si elle est libre. */
  heldBy: string | null;
}

export interface GameView {
  options: PuzzleOptions;
  grid: Grid;
  pieces: PieceView[];
  /** Pièces posées sur le total, pour la barre d'avancement. */
  done: number;
  total: number;
  startedAt: number;
  finishedAt: number | null;
}

export function viewFor(state: GameState): GameView {
  return {
    options: { ...state.options },
    grid: { ...state.grid },
    pieces: state.pieces.map((piece) => ({
      id: piece.id,
      col: piece.col,
      row: piece.row,
      edges: { ...piece.edges },
      at: { ...piece.at },
      group: piece.group,
      placed: piece.placed,
      turn: piece.turn,
      heldBy: state.held[piece.group] ?? null,
    })),
    done: state.done,
    total: state.pieces.length,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  };
}

/**
 * L'avancement, en une ligne.
 *
 * Sert au salon et à la liste des tables : on veut savoir où en est un puzzle
 * sans recevoir ses cinq cents pièces.
 */
export function progressOf(state: GameState): { done: number; total: number; groups: number } {
  const groups = new Set(state.pieces.map((piece) => piece.group));
  return { done: state.done, total: state.pieces.length, groups: groups.size };
}
