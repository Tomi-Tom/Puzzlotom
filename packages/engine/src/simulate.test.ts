import { describe, expect, it } from 'vitest';

import { solveDefault } from './simulate.js';
import { DEFAULT_OPTIONS } from './types.js';

/**
 * Secondes de recherche par pièce, à vue humaine, sur un puzzle sans
 * rotation ni indice caché : chercher la bonne pièce dans le tas prend
 * plus de temps que la poser. Valeur assumée, faute de mesure de terrain —
 * c'est le nombre que change quiconque veut recalibrer cette cible.
 */
const SECONDS_PER_PIECE = 9;

describe('le rythme d’une partie par défaut', () => {
  it('mesure le plancher d’actions du moteur pour les réglages par défaut', () => {
    const report = solveDefault(DEFAULT_OPTIONS, 42);
    expect(report.pieces).toBeGreaterThanOrEqual(44); // la grille s'ajuste au format (R11)
    expect(report.actions).toBe(report.pieces * 2); // un grab, un drop, par pièce
  });

  it('vise une partie solo entre 5 et 10 minutes', () => {
    const report = solveDefault(DEFAULT_OPTIONS, 42);
    const estimatedSeconds = report.pieces * SECONDS_PER_PIECE;
    expect(estimatedSeconds).toBeGreaterThanOrEqual(5 * 60);
    expect(estimatedSeconds).toBeLessThanOrEqual(10 * 60);
  });
});
