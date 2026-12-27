/**
 * La géométrie du téléphone, sans navigateur : quoi montrer où, et où poser.
 *
 * Le plateau fait trois cadres de large et les pièces y sont dispersées. Sur
 * un PC on voit tout ; sur un téléphone, tout montrer donne des pièces de
 * vingt-cinq pixels. Ici la règle est autre, et elle tient en une phrase :
 * **le verre montre le cadre, et tout ce qui n'est pas dans le cadre attend
 * dans la réserve**, à portée de pouce, à une taille qui se lit.
 *
 * Rien de tout cela ne change la partie : les positions restent celles du
 * serveur, et les joueurs au PC voient la même table que d'habitude.
 */

import { isBorder, type Grid, type PieceView, type Point } from '@puzzlotom/engine';

export interface Vue {
  zoom: number;
  /** Position du coin du cadre, en pixels, depuis le coin du verre. */
  x: number;
  y: number;
}

export interface Taille {
  w: number;
  h: number;
}

/** Une pièce seule, ou plusieurs déjà assemblées : ce que la main prend. */
export interface Bloc {
  /** Le plus petit numéro du groupe : stable tant que le groupe ne change pas. */
  cle: number;
  pieces: PieceView[];
  /** La pièce qui sert de repère : la première. */
  ancre: PieceView;
  col: number;
  row: number;
  cols: number;
  rows: number;
}

export type Tri = 'vrac' | 'bords' | 'teintes';

export function enBloc(pieces: PieceView[]): Bloc {
  const ancre = pieces[0] as PieceView;
  const cols = pieces.map((piece) => piece.col);
  const rows = pieces.map((piece) => piece.row);
  const col = Math.min(...cols);
  const row = Math.min(...rows);
  return {
    cle: ancre.id,
    pieces,
    ancre,
    col,
    row,
    cols: Math.max(...cols) - col + 1,
    rows: Math.max(...rows) - row + 1,
  };
}

/** Les groupes encore à poser, dans l'ordre des numéros. */
export function lesBlocs(pieces: readonly PieceView[]): Bloc[] {
  const groupes = new Map<number, PieceView[]>();
  for (const piece of pieces) {
    if (piece.placed) continue;
    const liste = groupes.get(piece.group);
    if (liste === undefined) groupes.set(piece.group, [piece]);
    else liste.push(piece);
  }
  return [...groupes.values()].map(enBloc);
}

/** Vrai si une partie du bloc est dans le cadre. `ou` rend la position vive. */
export function dansLeCadre(bloc: Bloc, grid: Grid, ou: (piece: PieceView) => Point): boolean {
  return bloc.pieces.some((piece) => {
    const at = ou(piece);
    const x = at.x + grid.cellW / 2;
    const y = at.y + grid.cellH / 2;
    return x > 0 && x < 1 && y > 0 && y < 1;
  });
}

/** Un mélange stable : le même numéro tombe toujours au même rang. */
export function melange(id: number): number {
  let h = Math.imul(id + 1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Le rang d'une couleur dans le tri par teintes.
 *
 * Les couleurs franches se suivent le long de l'arc-en-ciel ; les gris, qui
 * n'ont pas de teinte à eux, viennent après, du sombre au clair.
 */
export function rangDeTeinte(r: number, v: number, b: number): number {
  const haut = Math.max(r, v, b);
  const bas = Math.min(r, v, b);
  const ecart = haut - bas;
  const clarte = (haut + bas) / 510;
  if (haut === 0 || ecart / haut < 0.12) return 10 + clarte;
  const teinte =
    haut === r ? ((v - b) / ecart + 6) % 6 : haut === v ? (b - r) / ecart + 2 : (r - v) / ecart + 4;
  // Par sixième de tour, puis du sombre au clair : deux verts voisins restent
  // voisins, et la réserve se lit comme des tas.
  return Math.round(teinte * 2) / 2 + clarte * 0.45;
}

/**
 * L'ordre de la réserve.
 *
 * Les morceaux déjà assemblés d'abord : quelqu'un y a travaillé. Jamais
 * l'ordre des numéros, qui est celui de l'image et donnerait la solution.
 */
export function ranger(
  blocs: readonly Bloc[],
  tri: Tri,
  grid: Grid,
  teintes: readonly number[] | null,
): Bloc[] {
  const auBord = (bloc: Bloc): boolean =>
    bloc.pieces.some((piece) => isBorder(grid, piece.col, piece.row));
  const cle = (bloc: Bloc): number => {
    if (tri === 'teintes' && teintes !== null) return teintes[bloc.cle] ?? 99;
    if (tri === 'bords') return auBord(bloc) ? 0 : 1;
    return 0;
  };
  return blocs
    .map((bloc) => ({ bloc, n: bloc.pieces.length > 1 ? 0 : 1, k: cle(bloc), m: melange(bloc.cle) }))
    .sort((a, b) => a.n - b.n || a.k - b.k || a.m - b.m)
    .map((entree) => entree.bloc);
}

/**
 * La case du cadre sous un point, ou `null` si l'on vise à côté.
 *
 * Un doigt n'a pas la précision d'une souris : on accepte un tiers de case de
 * débord, et la case la plus proche l'emporte.
 */
export function caseVisee(centre: Point, grid: Grid): { col: number; row: number } | null {
  const c = centre.x / grid.cellW;
  const r = centre.y / grid.cellH;
  if (c < -0.35 || r < -0.35 || c > grid.cols + 0.35 || r > grid.rows + 0.35) return null;
  return {
    col: Math.min(grid.cols - 1, Math.max(0, Math.floor(c))),
    row: Math.min(grid.rows - 1, Math.max(0, Math.floor(r))),
  };
}

/**
 * Tout le cadre à l'écran, aussi grand que possible.
 *
 * S'il reste de la hauteur, le cadre se tient un peu au-dessus du milieu : la
 * bande libre est en bas, du côté de la réserve et des commandes.
 */
export function cadrer(verre: Taille, cadre: Taille, marge = 18): Vue {
  const zoom = Math.max(
    0.05,
    Math.min((verre.w - 2 * marge) / cadre.w, (verre.h - 2 * marge) / cadre.h),
  );
  const libre = verre.h - cadre.h * zoom;
  return {
    zoom,
    x: (verre.w - cadre.w * zoom) / 2,
    y: Math.max(Math.min(marge + 8, libre / 2), libre / 2 - 30),
  };
}

/** Change le zoom sans que bouge le point qu'on regarde. */
export function approcher(vue: Vue, zoom: number, px: number, py: number): Vue {
  const k = zoom / vue.zoom;
  return { zoom, x: px - (px - vue.x) * k, y: py - (py - vue.y) * k };
}

/** Empêche de perdre le cadre hors de l'écran. */
export function borner(vue: Vue, verre: Taille, cadre: Taille): Vue {
  const axe = (pos: number, place: number, taille: number): number => {
    const marge = taille > place ? Math.min(70, place * 0.2) : 8;
    const a = marge;
    const b = place - taille - marge;
    return Math.min(Math.max(a, b), Math.max(Math.min(a, b), pos));
  };
  return {
    zoom: vue.zoom,
    x: axe(vue.x, verre.w, cadre.w * vue.zoom),
    y: axe(vue.y, verre.h, cadre.h * vue.zoom),
  };
}

/** Où ranger, sur la table des autres, une pièce rendue à la réserve. */
export function aCote(grid: Grid, id: number): Point {
  const a = (melange(id) % 1000) / 1000;
  const b = (melange(id + 7919) % 1000) / 1000;
  return { x: a * (1 - grid.cellW), y: 1 + grid.cellH * 0.6 + b * 0.6 };
}
