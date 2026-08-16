/** Les types du moteur. Rien ici ne dépend du réseau ni de React. */

/**
 * Les nombres de pièces proposés.
 *
 * Ce sont des nombres *visés*, pas obtenus : la grille doit respecter le format
 * de l'image, et 100 pièces sur une photo panoramique donneront 20 × 5 plutôt
 * que 10 × 10. On annonce donc toujours le compte réel après découpe (R11).
 */
export const PIECE_COUNTS = [12, 24, 48, 100, 192, 300, 500] as const;
export type PieceCount = (typeof PIECE_COUNTS)[number];

/** Une position, en coordonnées du plateau. */
export interface Point {
  x: number;
  y: number;
}

/**
 * L'orientation d'une languette sur un bord.
 *
 * `0` pour un bord de cadre, qui est droit. Sinon `1` ou `-1` : la bosse sort
 * d'un côté et le creux rentre de l'autre. Deux pièces voisines partagent le
 * même bord et lisent la même valeur avec un signe opposé — c'est ce qui
 * garantit qu'elles s'emboîtent sans avoir à comparer quoi que ce soit.
 */
export type Tab = -1 | 0 | 1;

/** Les quatre bords d'une pièce, dans le sens des aiguilles d'une montre. */
export interface Edges {
  top: Tab;
  right: Tab;
  bottom: Tab;
  left: Tab;
}

export interface PuzzleOptions {
  /** Nombre de pièces demandé, avant ajustement au format de l'image (R10). */
  pieces: PieceCount;
  /**
   * Les pièces peuvent être tournées.
   *
   * Faux par défaut, et ce n'est pas un manque : la rotation multiplie par
   * quatre l'espace de recherche de chaque pièce, ce qui transforme un plaisir
   * en corvée. Les puzzles en ligne qui la proposent la mettent en option
   * avancée, jamais par défaut.
   */
  rotation: boolean;
  /** L'aperçu de l'image reste affiché pendant la partie (R30). */
  preview: boolean;
}

export const DEFAULT_OPTIONS: PuzzleOptions = {
  pieces: 48,
  rotation: false,
  preview: true,
};

/** La grille effective, une fois le format de l'image pris en compte. */
export interface Grid {
  cols: number;
  rows: number;
  /** Largeur d'une pièce, en fraction de la largeur de l'image. */
  cellW: number;
  cellH: number;
}

/**
 * Une pièce, telle que le moteur la connaît.
 *
 * Elle ne porte pas son image : le client la découpe lui-même à partir de la
 * photo et de `col`/`row`. Le moteur ne s'occupe que de la position et de
 * l'appartenance à un groupe.
 */
export interface Piece {
  id: number;
  col: number;
  row: number;
  edges: Edges;
  /** Position courante du coin haut-gauche, en unités de plateau. */
  at: Point;
  /**
   * Le groupe auquel la pièce appartient.
   *
   * Une pièce seule est son propre groupe. Deux pièces assemblées partagent le
   * même identifiant et se déplacent ensemble : c'est ce qui distingue un vrai
   * puzzle d'un jeu de taquin, et c'est la seule structure de données du moteur
   * qui compte vraiment.
   */
  group: number;
  /** Vrai quand la pièce est à sa place définitive, dans le cadre. */
  placed: boolean;
  /** Quart de tour appliqué, de 0 à 3. Toujours 0 sans l'option rotation. */
  turn: 0 | 1 | 2 | 3;
}

export interface GameState {
  options: PuzzleOptions;
  grid: Grid;
  pieces: Piece[];
  /**
   * Qui tient quoi.
   *
   * La clé est un identifiant de groupe, la valeur le joueur qui l'a saisi.
   * Sans ce verrou, deux joueurs qui attrapent la même pièce se la volent
   * quinze fois par seconde et elle clignote entre deux positions (R50).
   */
  held: Record<number, string>;
  /** Nombre de pièces posées, pour l'avancement. */
  done: number;
  startedAt: number;
  finishedAt: number | null;
}

export type Action =
  /** Saisir un groupe. Refusé si quelqu'un d'autre le tient déjà. */
  | { type: 'grab'; piece: number }
  /** Déplacer le groupe saisi. Le serveur n'en diffuse qu'une partie (R52). */
  | { type: 'move'; piece: number; to: Point }
  /** Lâcher : c'est ici que l'aimantation et l'assemblage se décident. */
  | { type: 'drop'; piece: number; to: Point }
  /** Tourner d'un quart de tour, si l'option est active. */
  | { type: 'turn'; piece: number }
  /** Relâcher sans bouger : le verrou tombe. */
  | { type: 'release'; piece: number };

export type GameEvent =
  | { type: 'grabbed'; piece: number; by: string }
  | { type: 'moved'; piece: number; to: Point; by: string }
  | { type: 'dropped'; piece: number; to: Point; by: string }
  | { type: 'joined'; pieces: number[]; group: number; by: string }
  | { type: 'placed'; pieces: number[]; by: string }
  | { type: 'turned'; piece: number; turn: 0 | 1 | 2 | 3; by: string }
  | { type: 'released'; piece: number }
  | { type: 'solved'; ms: number };

export interface GameStep {
  state: GameState;
  events: GameEvent[];
}

/** Le générateur, injecté : une graine donne toujours la même découpe. */
export interface Rng {
  nextInt(bound: number): number;
  /** Un flottant dans `[0, 1)`, pour les positions de mélange. */
  next(): number;
}

export class IllegalActionError extends Error {
  constructor(
    readonly code: IllegalCode,
    message: string,
  ) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

export type IllegalCode =
  | 'unknown-piece'
  | 'held-by-other'
  | 'not-held'
  | 'already-placed'
  | 'no-rotation'
  | 'game-over'
  | 'unknown-action';
