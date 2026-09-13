import { BOARD_MARGIN, type Grid } from '@puzzlotom/engine';

import { BOX } from './shape.js';

export interface FitBox {
  width: number;
  height: number;
}

export interface FitResult {
  zoom: number;
  x: number;
  y: number;
}

/**
 * Le cadrage de « tout voir ».
 *
 * Une pièce déborde de sa case d'un facteur `(BOX - 1) / 2` de chaque
 * côté — c'est le débord des languettes, voir `shape.ts`. Sans cette
 * marge, les pièces posées au bord de la zone de mélange sont coupées,
 * même « tout vu » (audit, P1).
 *
 * Sur un écran étroit, trois cadres de large donnent des pièces qu'on
 * distingue sans pouvoir les saisir : on cadre plus serré et l'on assume
 * qu'une partie des pièces attend hors champ.
 */
export function computeFitView(
  surface: FitBox,
  frame: FitBox,
  grid: Pick<Grid, 'cellW' | 'cellH'>,
  zoomMin: number,
): FitResult {
  const whole = 1 + 2 * BOARD_MARGIN;
  const frames = surface.width < 600 ? Math.min(whole, 1.7) : whole;
  const bleed = ((BOX - 1) / 2) * Math.max(grid.cellW, grid.cellH);
  const totalFrames = frames + 2 * bleed;

  const zoom = Math.max(
    zoomMin,
    Math.min(surface.width / (frame.width * totalFrames), surface.height / (frame.height * totalFrames)),
  );

  // Le milieu du cadre vient au milieu de l'écran : le monde est posé à son
  // coin supérieur gauche, il faut donc reculer d'un demi-cadre.
  return {
    zoom,
    x: -0.5 * frame.width * zoom,
    y: -0.5 * frame.height * zoom,
  };
}
