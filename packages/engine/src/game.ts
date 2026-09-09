/**
 * La machine à états d'un puzzle.
 *
 * Trois idées portent tout le fichier.
 *
 * **Le groupe est la seule structure qui compte.** Une pièce isolée est son
 * propre groupe ; deux pièces assemblées en partagent un. Tout le reste —
 * déplacer, lâcher, aimanter, gagner — se raisonne sur des groupes, jamais sur
 * des pièces. C'est ce qui fait la différence entre un vrai puzzle et un jeu de
 * taquin où chaque pièce reste seule jusqu'à la fin.
 *
 * **L'assemblage se décide au lâcher, pas au survol.** Pendant qu'on glisse, il
 * ne se passe rien : ni magnétisme, ni test de voisinage. Au moment où on lâche,
 * on regarde si le groupe tombe assez près de sa place ou d'un voisin
 * compatible. Décider en cours de glissement ferait sauter les pièces sous le
 * doigt, ce qui est la sensation la plus désagréable qu'un puzzle puisse donner.
 *
 * **Rien n'est jamais définitif sauf le cadre.** Une pièce posée à sa place
 * exacte se verrouille ; tout le reste peut être repris, déplacé, séparé. Un
 * puzzle où l'on ne peut pas défaire est un puzzle où l'on a peur de poser.
 */

import { edgesOf, gridFor, tabsFor } from './cut.js';
import {
  DEFAULT_OPTIONS,
  IllegalActionError,
  type Action,
  type GameEvent,
  type GameState,
  type GameStep,
  type Grid,
  type Piece,
  type Point,
  type PuzzleOptions,
  type Rng,
} from './types.js';

export { DEFAULT_OPTIONS };

/**
 * Distance d'aimantation, en fraction de la plus petite dimension d'une pièce.
 *
 * Vingt-cinq pour cent : assez large pour pardonner un lâcher approximatif au
 * doigt sur un téléphone, assez étroit pour qu'on ne colle pas une pièce à la
 * place de sa voisine. En dessous de quinze pour cent, le puzzle devient un
 * test de précision ; au-dessus de quarante, les pièces se posent toutes seules
 * et le jeu se joue sans qu'on le joue.
 */
export const SNAP_RATIO = 0.25;

/** Le plateau fait trois fois le cadre : de la place autour pour étaler. */
export const BOARD_MARGIN = 1;

export function sanitizeOptions(raw: unknown): PuzzleOptions {
  const source: Record<string, unknown> =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const pieces = source.pieces;
  return {
    pieces:
      typeof pieces === 'number' && pieces >= 4 && pieces <= 1000
        ? (Math.round(pieces) as PuzzleOptions['pieces'])
        : DEFAULT_OPTIONS.pieces,
    rotation: typeof source.rotation === 'boolean' ? source.rotation : DEFAULT_OPTIONS.rotation,
    preview: typeof source.preview === 'boolean' ? source.preview : DEFAULT_OPTIONS.preview,
  };
}

export interface CreateOptions {
  options?: unknown;
  /** Largeur divisée par hauteur de l'image, pour choisir la grille. */
  ratio: number;
  /** Horodatage de départ, injecté : le moteur ne lit pas l'horloge. */
  now: number;
}

/**
 * Un puzzle neuf : découpé, mélangé, prêt à être fait.
 *
 * Les pièces sont éparpillées **autour** du cadre et jamais dedans. Un puzzle
 * qui démarre avec des pièces posées au milieu de la zone d'assemblage oblige à
 * tout dégager avant de commencer, ce que personne ne fait avec une vraie boîte.
 */
export function createGame({ options, ratio, now }: CreateOptions, rng: Rng): GameStep {
  const clean = sanitizeOptions(options);
  const grid = gridFor(clean.pieces, ratio);
  const tabs = tabsFor(grid, rng);

  const pieces: Piece[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const id = row * grid.cols + col;
      pieces.push({
        id,
        col,
        row,
        edges: edgesOf(tabs, col, row),
        at: scatter(grid, rng),
        group: id,
        placed: false,
        turn: clean.rotation ? ((rng.nextInt(4) as 0 | 1 | 2 | 3)) : 0,
      });
    }
  }

  return {
    state: {
      options: clean,
      grid,
      pieces,
      held: {},
      done: 0,
      startedAt: now,
      finishedAt: null,
    },
    events: [],
  };
}

/**
 * Une position de départ, hors du cadre.
 *
 * Le plateau s'étend d'une largeur de cadre de chaque côté ; on tire dans cette
 * couronne. Le tirage est rejeté tant qu'il tombe dans le cadre, ce qui arrive
 * une fois sur cinq et ne coûte rien.
 */
function scatter(grid: Grid, rng: Rng): Point {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const x = -BOARD_MARGIN + rng.next() * (1 + 2 * BOARD_MARGIN);
    const y = -BOARD_MARGIN + rng.next() * (1 + 2 * BOARD_MARGIN);
    const insideFrame = x > -grid.cellW && x < 1 && y > -grid.cellH && y < 1;
    if (!insideFrame) return { x, y };
  }
  // Repli : le bord gauche du plateau, toujours hors cadre.
  return { x: -BOARD_MARGIN * 0.9, y: -BOARD_MARGIN + rng.next() * (1 + 2 * BOARD_MARGIN) };
}

/** La place exacte d'une pièce dans le cadre. */
export function homeOf(piece: Piece, grid: Grid): Point {
  return { x: piece.col * grid.cellW, y: piece.row * grid.cellH };
}

function pieceOf(state: GameState, id: number): Piece {
  const piece = state.pieces[id];
  if (piece === undefined) throw new IllegalActionError('unknown-piece', 'Pièce inconnue');
  return piece;
}

/** Toutes les pièces d'un groupe. */
export function groupOf(state: GameState, group: number): Piece[] {
  return state.pieces.filter((piece) => piece.group === group);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Le seuil d'aimantation, en unités de plateau. */
export function snapDistance(grid: Grid): number {
  return Math.min(grid.cellW, grid.cellH) * SNAP_RATIO;
}

function applyGrab(state: GameState, id: number, by: string): GameStep {
  const piece = pieceOf(state, id);
  if (piece.placed) throw new IllegalActionError('already-placed', 'Cette pièce est posée');

  const holder = state.held[piece.group];
  if (holder !== undefined && holder !== by) {
    throw new IllegalActionError('held-by-other', 'Quelqu’un tient déjà cette pièce');
  }

  return {
    state: { ...state, held: { ...state.held, [piece.group]: by } },
    events: [{ type: 'grabbed', piece: id, by }],
  };
}

/**
 * Déplace tout le groupe, en gardant les écarts entre ses pièces.
 *
 * La pièce saisie est posée **exactement** à la position demandée, et les
 * autres suivent par leur écart. Tout déplacer par delta paraît plus simple,
 * mais chaque opération y perd quelques bits de précision : sur un puzzle où
 * l'on traîne les mêmes pièces cinquante fois, la dérive finit par se voir à
 * l'aimantation, qui compare des distances.
 */
function shift(state: GameState, group: number, anchor: number, to: Point): Piece[] {
  const held = state.pieces[anchor];
  if (held === undefined) return state.pieces;
  const delta = { x: to.x - held.at.x, y: to.y - held.at.y };

  return state.pieces.map((piece) => {
    if (piece.group !== group) return piece;
    if (piece.id === anchor) return { ...piece, at: { x: to.x, y: to.y } };
    return { ...piece, at: { x: piece.at.x + delta.x, y: piece.at.y + delta.y } };
  });
}

function requireHold(state: GameState, piece: Piece, by: string): void {
  const holder = state.held[piece.group];
  if (holder === undefined) throw new IllegalActionError('not-held', 'Cette pièce n’est pas saisie');
  if (holder !== by) throw new IllegalActionError('held-by-other', 'Quelqu’un d’autre la tient');
}

function applyMove(state: GameState, id: number, to: Point, by: string): GameStep {
  const piece = pieceOf(state, id);
  requireHold(state, piece, by);
  return {
    state: { ...state, pieces: shift(state, piece.group, id, to) },
    events: [{ type: 'moved', piece: id, to, by }],
  };
}

/**
 * Lâcher, et voir ce qui se colle.
 *
 * Deux aimantations, dans cet ordre. D'abord le cadre : si le groupe tombe à sa
 * place exacte, il s'y verrouille en entier. Ensuite les voisins : si une pièce
 * du groupe se retrouve à côté d'une pièce compatible, les deux groupes
 * fusionnent et le groupe déplacé s'aligne sur celui qui ne bougeait pas.
 *
 * L'ordre compte : sans lui, une pièce lâchée à sa place mais aussi près d'un
 * voisin flottant emmènerait tout le cadre avec elle.
 */
function applyDrop(state: GameState, id: number, to: Point, by: string, now?: number): GameStep {
  const piece = pieceOf(state, id);
  requireHold(state, piece, by);

  const pieces = shift(state, piece.group, id, to);
  const held = { ...state.held };
  delete held[piece.group];

  let next: GameState = { ...state, pieces, held };
  const events: GameEvent[] = [{ type: 'dropped', piece: id, to, by }];

  const snapped = snapToFrame(next, piece.group, by);
  if (snapped !== null) {
    next = snapped.state;
    events.push(...snapped.events);
  } else {
    const merged = snapToNeighbour(next, piece.group, by);
    if (merged !== null) {
      next = merged.state;
      events.push(...merged.events);
    }
  }

  if (next.finishedAt === null && next.done === next.pieces.length) {
    const finishedAt = now ?? state.startedAt + 1;
    next = { ...next, finishedAt };
    events.push({ type: 'solved', ms: finishedAt - state.startedAt });
  }

  return { state: next, events };
}

/** Le groupe est-il à sa place dans le cadre ? Si oui, il s'y verrouille. */
function snapToFrame(state: GameState, group: number, by: string): GameStep | null {
  const members = groupOf(state, group);
  const first = members[0];
  if (first === undefined) return null;
  if (first.turn !== 0) return null;

  const home = homeOf(first, state.grid);
  if (distance(first.at, home) > snapDistance(state.grid)) return null;

  // Un seul écart suffit : le groupe est rigide, donc si sa première pièce est
  // à sa place, toutes le sont.
  const delta = { x: home.x - first.at.x, y: home.y - first.at.y };
  const ids = members.map((piece) => piece.id);
  const pieces = state.pieces.map((piece) =>
    piece.group === group
      ? {
          ...piece,
          at: { x: piece.at.x + delta.x, y: piece.at.y + delta.y },
          placed: true,
        }
      : piece,
  );

  return {
    state: { ...state, pieces, done: state.done + members.length },
    events: [{ type: 'placed', pieces: ids, by }],
  };
}

/**
 * Le groupe touche-t-il un voisin compatible ?
 *
 * Compatible veut dire : deux pièces adjacentes dans la grille d'origine, dont
 * l'écart courant est proche de l'écart qu'elles auraient une fois assemblées.
 * On ne compare jamais les languettes : elles sont complémentaires par
 * construction (voir `cut.ts`), les vérifier serait vérifier deux fois.
 */
function snapToNeighbour(state: GameState, group: number, by: string): GameStep | null {
  const limit = snapDistance(state.grid);
  const members = groupOf(state, group);

  for (const piece of members) {
    for (const other of state.pieces) {
      if (other.group === group) continue;
      if (other.turn !== piece.turn) continue;

      const dCol = other.col - piece.col;
      const dRow = other.row - piece.row;
      const adjacent = Math.abs(dCol) + Math.abs(dRow) === 1;
      if (!adjacent) continue;

      const want = { x: dCol * state.grid.cellW, y: dRow * state.grid.cellH };
      const have = { x: other.at.x - piece.at.x, y: other.at.y - piece.at.y };
      if (Math.hypot(want.x - have.x, want.y - have.y) > limit) continue;

      // Le groupe qu'on vient de lâcher s'aligne sur celui qui était posé :
      // l'inverse ferait bouger sous les yeux des pièces qu'on n'a pas touchées.
      const delta = { x: want.x - have.x, y: want.y - have.y };
      const target = other.group;
      const ids = members.map((entry) => entry.id);
      const pieces = state.pieces.map((entry) =>
        entry.group === group
          ? {
              ...entry,
              at: { x: entry.at.x - delta.x, y: entry.at.y - delta.y },
              group: target,
              placed: other.placed,
            }
          : entry,
      );

      const joined: GameEvent = { type: 'joined', pieces: ids, group: target, by };
      // Se raccrocher à un groupe déjà posé revient à se poser aussi.
      if (other.placed) {
        return {
          state: { ...state, pieces, done: state.done + members.length },
          events: [joined, { type: 'placed', pieces: ids, by }],
        };
      }
      return { state: { ...state, pieces }, events: [joined] };
    }
  }

  return null;
}

function applyTurn(state: GameState, id: number, by: string): GameStep {
  if (!state.options.rotation) {
    throw new IllegalActionError('no-rotation', 'La rotation est désactivée sur cette table');
  }
  const piece = pieceOf(state, id);
  requireHold(state, piece, by);
  const turn = (((piece.turn + 1) % 4) as 0 | 1 | 2 | 3);
  const pieces = state.pieces.map((entry) =>
    entry.group === piece.group ? { ...entry, turn } : entry,
  );
  return { state: { ...state, pieces }, events: [{ type: 'turned', piece: id, turn, by }] };
}

function applyRelease(state: GameState, id: number, by: string): GameStep {
  const piece = pieceOf(state, id);
  if (state.held[piece.group] !== by) return { state, events: [] };
  const held = { ...state.held };
  delete held[piece.group];
  return { state: { ...state, held }, events: [{ type: 'released', piece: id }] };
}

/**
 * Applique une action et rend un nouvel état.
 *
 * `by` est l'identifiant du joueur : c'est lui qui fait respecter le verrou.
 * Le moteur ne modifie jamais l'état reçu.
 */
export function applyAction(state: GameState, action: Action, by: string, now?: number): GameStep {
  if (state.finishedAt !== null) {
    throw new IllegalActionError('game-over', 'Le puzzle est terminé');
  }

  switch (action.type) {
    case 'grab':
      return applyGrab(state, action.piece, by);
    case 'move':
      return applyMove(state, action.piece, action.to, by);
    case 'drop':
      return applyDrop(state, action.piece, action.to, by, now);
    case 'turn':
      return applyTurn(state, action.piece, by);
    case 'release':
      return applyRelease(state, action.piece, by);
    default:
      throw new IllegalActionError('unknown-action', 'Action inconnue');
  }
}

/** Libère tout ce qu'un joueur tenait : il vient de partir. */
export function releaseAll(state: GameState, by: string): GameState {
  const held: Record<number, string> = {};
  for (const [group, holder] of Object.entries(state.held)) {
    if (holder !== by) held[Number(group)] = holder;
  }
  return { ...state, held };
}
