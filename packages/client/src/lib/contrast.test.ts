import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { contrastRatio } from './contrast.js';

// Sous jsdom, `URL` est celle du navigateur factice et `fileURLToPath` la
// refuse : on lui passe la chaîne `href`, qu'il reparse lui-même.
const ici = (relatif: string): string => fileURLToPath(new URL(relatif, import.meta.url).href);

describe('contrastRatio', () => {
  it('calcule 21:1 entre blanc et noir', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });
});

describe('le cadre du plateau reste lisible sur n’importe quelle photo', () => {
  // Deux anneaux, l'un clair et l'un sombre : sur un fond clair c'est le
  // sombre qui porte le contraste, sur un fond sombre c'est le clair —
  // voir styles.css, `.board-frame`. Les deux couleurs sont celles de la
  // palette posée à la tâche 5.1 : le carton et la nuit.
  const CLAIR = '#e8dcc8';
  const SOMBRE = '#14100c';

  it('l’anneau clair contraste sur le feutre du cadre', () => {
    // Le creux de la cuvette, `color-mix(--feutre 88%, black)`.
    expect(contrastRatio(CLAIR, '#284033')).toBeGreaterThanOrEqual(3);
  });

  it('l’anneau sombre contraste sur une photo claire représentative', () => {
    expect(contrastRatio(SOMBRE, '#e8dcc8')).toBeGreaterThanOrEqual(3);
  });
});

describe('la nouvelle palette est posée', () => {
  it('déclare les cinq tons de l’identité « la boîte ouverte »', () => {
    const css = readFileSync(ici('../styles.css'), 'utf8');
    expect(css).toMatch(/--nuit:\s*#14100c/i);
    expect(css).toMatch(/--feutre:\s*#2e4a3a/i);
    expect(css).toMatch(/--noyer:\s*#8a5a34/i);
    expect(css).toMatch(/--carton:\s*#e8dcc8/i);
    expect(css).toMatch(/--laiton:\s*#e0a33c/i);
  });
});
