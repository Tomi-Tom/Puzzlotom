import { describe, expect, it } from 'vitest';

import { contrastRatio } from './contrast.js';

describe('contrastRatio', () => {
  it('calcule 21:1 entre blanc et noir', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });
});

describe('le cadre du plateau reste lisible sur n’importe quelle photo', () => {
  // Deux anneaux, l'un clair et l'un sombre : sur un fond clair c'est le
  // sombre qui porte le contraste, sur un fond sombre c'est le clair —
  // voir styles.css, `.board-frame`. La couleur de l'anneau sombre
  // deviendra `--nuit` à la tâche 5.1.
  const CLAIR = '#f4ece1';
  const SOMBRE = '#14100c';

  it('l’anneau clair contraste sur un fond de bois sombre', () => {
    expect(contrastRatio(CLAIR, '#1b1712')).toBeGreaterThanOrEqual(3);
  });

  it('l’anneau sombre contraste sur une photo claire représentative', () => {
    expect(contrastRatio(SOMBRE, '#e8dcc8')).toBeGreaterThanOrEqual(3);
  });
});
