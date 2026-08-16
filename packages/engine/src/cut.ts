/**
 * La découpe : d'un nombre de pièces et d'un format d'image, une grille.
 *
 * C'est la première chose que le jeu fait, et celle qu'on remarque le moins
 * quand elle est bien faite. Deux règles la gouvernent.
 *
 * **Les pièces doivent être presque carrées.** Un puzzle dont les pièces font
 * deux fois plus large que haut est laid et se joue mal : on ne reconnaît plus
 * une pièce à sa forme. On cherche donc la grille dont le rapport largeur sur
 * hauteur d'une cellule est le plus proche de un, pas celle qui donne
 * exactement le nombre demandé.
 *
 * **Le nombre demandé est un vœu, pas une commande.** Cent pièces sur une photo
 * panoramique donneront 20 × 5, soit cent pile ; sur un format 3:2, la grille
 * la plus carrée est 12 × 8, soit quatre-vingt-seize. Annoncer « 100 » et en
 * livrer 96 sans le dire serait un mensonge de plus dans un jeu qui n'en a pas
 * besoin : le compte réel est rendu par `gridFor` et affiché tel quel.
 */

import type { Edges, Grid, Rng, Tab } from './types.js';

/**
 * La grille la plus régulière pour un nombre de pièces et un format donnés.
 *
 * `ratio` est la largeur divisée par la hauteur de l'image. On essaie toutes
 * les largeurs de grille possibles, on en déduit la hauteur, et l'on garde
 * celle dont les cellules sont les plus carrées — en départageant par la
 * proximité au nombre demandé.
 */
export function gridFor(pieces: number, ratio: number): Grid {
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  const target = Math.max(4, Math.round(pieces));

  let best: Grid | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  // Une grille de puzzle n'a jamais moins de deux colonnes ni plus que le
  // nombre de pièces demandé : au-delà, on obtient une bande d'une seule ligne.
  for (let cols = 2; cols <= target; cols += 1) {
    const rows = Math.max(2, Math.round(target / cols));
    const cellW = 1 / cols;
    const cellH = 1 / rows;

    // À quel point la cellule s'écarte du carré, une fois l'image étirée.
    const shape = Math.abs(Math.log((cellW * safeRatio) / cellH));
    // À quel point le compte s'écarte de ce qui a été demandé.
    const count = Math.abs(cols * rows - target) / target;
    // La forme prime : mieux vaut 96 pièces carrées que 100 pièces allongées.
    const score = shape * 3 + count;

    if (score < bestScore) {
      bestScore = score;
      best = { cols, rows, cellW, cellH };
    }
  }

  return best ?? { cols: 4, rows: 3, cellW: 1 / 4, cellH: 1 / 3 };
}

/** Le nombre de pièces effectivement obtenu. */
export function pieceCountOf(grid: Grid): number {
  return grid.cols * grid.rows;
}

/**
 * Les languettes de toute la grille.
 *
 * On tire une orientation par bord **intérieur**, une seule fois, et les deux
 * pièces qui le partagent la lisent avec un signe opposé. C'est ce qui rend
 * l'emboîtement exact par construction : il n'y a jamais deux bosses face à
 * face, parce qu'il n'y a jamais deux tirages pour un même bord.
 *
 * Les bords du cadre valent `0` : ils sont droits, et c'est ce qui permet de
 * commencer un puzzle par son contour.
 */
export interface TabGrid {
  /** `vertical[row][col]` : le bord entre la colonne `col-1` et `col`. */
  vertical: Tab[][];
  /** `horizontal[row][col]` : le bord entre la ligne `row-1` et `row`. */
  horizontal: Tab[][];
}

export function tabsFor(grid: Grid, rng: Rng): TabGrid {
  const vertical: Tab[][] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    const line: Tab[] = [];
    for (let col = 0; col <= grid.cols; col += 1) {
      // Les deux extrémités sont le cadre : droites.
      line.push(col === 0 || col === grid.cols ? 0 : rng.nextInt(2) === 0 ? -1 : 1);
    }
    vertical.push(line);
  }

  const horizontal: Tab[][] = [];
  for (let row = 0; row <= grid.rows; row += 1) {
    const line: Tab[] = [];
    for (let col = 0; col < grid.cols; col += 1) {
      line.push(row === 0 || row === grid.rows ? 0 : rng.nextInt(2) === 0 ? -1 : 1);
    }
    horizontal.push(line);
  }

  return { vertical, horizontal };
}

/**
 * Les quatre bords d'une pièce.
 *
 * Le signe est inversé d'un côté à l'autre du même bord : si le bord vertical
 * entre deux pièces vaut `1`, la pièce de gauche a une bosse à droite et celle
 * de droite un creux à gauche. Sans cette inversion, les deux auraient une
 * bosse et ne se toucheraient jamais.
 */
export function edgesOf(tabs: TabGrid, col: number, row: number): Edges {
  const left = tabs.vertical[row]?.[col] ?? 0;
  const right = tabs.vertical[row]?.[col + 1] ?? 0;
  const top = tabs.horizontal[row]?.[col] ?? 0;
  const bottom = tabs.horizontal[row + 1]?.[col] ?? 0;

  // `-0` est un piège discret : il vaut `0` pour `===` mais pas pour `Object.is`
  // ni pour un `Map`, et il se glisse partout dès qu'on nie un zéro. On rend
  // donc un vrai zéro, une fois pour toutes.
  const flip = (tab: Tab): Tab => (tab === 0 ? 0 : ((-tab) as Tab));

  return {
    left: flip(left),
    right,
    top: flip(top),
    bottom,
  };
}

/** Vrai si la pièce touche le cadre : utile pour l'option « bords d'abord ». */
export function isBorder(grid: Grid, col: number, row: number): boolean {
  return col === 0 || row === 0 || col === grid.cols - 1 || row === grid.rows - 1;
}
