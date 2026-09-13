import { describe, expect, it } from 'vitest';

import { computeFitView } from './viewport.js';

describe('computeFitView', () => {
  const frame = { width: 620, height: 620 };
  const grid = { cellW: 0.25, cellH: 1 / 3 }; // 12 pièces, 4×3

  it('cadre plus large qu’un calcul qui ignorerait le débord des pièces', () => {
    const withBleed = computeFitView({ width: 1280, height: 800 }, frame, grid, 0.35);
    // Le calcul naïf (sans marge) donnerait un zoom plus grand, donc des
    // pièces de bord hors champ — c'est exactement ce que l'audit a mesuré.
    const naiveZoom = Math.min(1280 / (frame.width * 3), 800 / (frame.height * 3));
    expect(withBleed.zoom).toBeLessThan(naiveZoom);
  });

  it('reste au-dessus du zoom minimal sur un tout petit écran', () => {
    const result = computeFitView({ width: 200, height: 200 }, frame, grid, 0.35);
    expect(result.zoom).toBeGreaterThanOrEqual(0.35);
  });

  it('centre le monde sur un demi-cadre', () => {
    const result = computeFitView({ width: 1280, height: 800 }, frame, grid, 0.35);
    expect(result.x).toBeCloseTo(-0.5 * frame.width * result.zoom, 10);
    expect(result.y).toBeCloseTo(-0.5 * frame.height * result.zoom, 10);
  });
});
