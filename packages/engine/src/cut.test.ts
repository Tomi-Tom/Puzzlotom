/**
 * La découpe.
 *
 * Deux propriétés font tout le reste : des pièces presque carrées, et des bords
 * complémentaires. La seconde est celle qui casse en silence — un puzzle dont
 * deux pièces voisines ont chacune une bosse ne se remarque qu'au moment où on
 * essaie de les emboîter, c'est-à-dire trop tard.
 */

import { describe, expect, it } from 'vitest';

import { edgesOf, gridFor, isBorder, pieceCountOf, tabsFor } from './cut.js';
import { createSeededRng } from './rng.js';

describe('gridFor', () => {
  it('donne des pièces presque carrées, quel que soit le format', () => {
    for (const ratio of [1, 4 / 3, 16 / 9, 3 / 2, 2 / 3, 0.5, 2.4]) {
      for (const pieces of [12, 48, 100, 300, 500]) {
        const grid = gridFor(pieces, ratio);
        // Le rapport d'une cellule à l'écran, une fois l'image étirée.
        const shape = (grid.cellW * ratio) / grid.cellH;
        expect(shape).toBeGreaterThan(0.6);
        expect(shape).toBeLessThan(1.7);
      }
    }
  });

  it('reste proche du nombre demandé', () => {
    for (const pieces of [12, 24, 48, 100, 192, 300, 500]) {
      const count = pieceCountOf(gridFor(pieces, 3 / 2));
      // Un quart d'écart au pire : on privilégie la forme, pas le compte.
      expect(Math.abs(count - pieces) / pieces).toBeLessThan(0.25);
    }
  });

  it('donne exactement le compte quand le format s’y prête', () => {
    // Une image carrée découpée en cent : dix sur dix, sans discussion.
    expect(pieceCountOf(gridFor(100, 1))).toBe(100);
    expect(pieceCountOf(gridFor(144, 1))).toBe(144);
  });

  it('encaisse un format absurde sans se plaindre', () => {
    for (const ratio of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const grid = gridFor(48, ratio);
      expect(grid.cols).toBeGreaterThanOrEqual(2);
      expect(grid.rows).toBeGreaterThanOrEqual(2);
    }
  });

  it('ne descend jamais sous deux lignes ou deux colonnes', () => {
    const grid = gridFor(12, 10);
    expect(grid.cols).toBeGreaterThanOrEqual(2);
    expect(grid.rows).toBeGreaterThanOrEqual(2);
  });
});

describe('tabsFor et edgesOf', () => {
  it('donne un cadre parfaitement droit', () => {
    const grid = gridFor(48, 1.5);
    const tabs = tabsFor(grid, createSeededRng(7));

    for (let col = 0; col < grid.cols; col += 1) {
      expect(edgesOf(tabs, col, 0).top).toBe(0);
      expect(edgesOf(tabs, col, grid.rows - 1).bottom).toBe(0);
    }
    for (let row = 0; row < grid.rows; row += 1) {
      expect(edgesOf(tabs, 0, row).left).toBe(0);
      expect(edgesOf(tabs, grid.cols - 1, row).right).toBe(0);
    }
  });

  it('rend les bords voisins complémentaires, partout', () => {
    // La propriété qui fait tenir le puzzle : à un bord partagé, l'un a la
    // bosse et l'autre le creux. Vérifié sur toute la grille.
    const grid = gridFor(300, 4 / 3);
    const tabs = tabsFor(grid, createSeededRng(1234));

    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        const here = edgesOf(tabs, col, row);
        if (col + 1 < grid.cols) {
          const right = edgesOf(tabs, col + 1, row);
          expect(here.right).toBe(-right.left);
          expect(here.right).not.toBe(0);
        }
        if (row + 1 < grid.rows) {
          const below = edgesOf(tabs, col, row + 1);
          expect(here.bottom).toBe(-below.top);
          expect(here.bottom).not.toBe(0);
        }
      }
    }
  });

  it('rejoue la même découpe avec la même graine', () => {
    const grid = gridFor(48, 1);
    const a = tabsFor(grid, createSeededRng(99));
    const b = tabsFor(grid, createSeededRng(99));
    expect(a).toEqual(b);
  });
});

describe('isBorder', () => {
  it('reconnaît le contour, et lui seul', () => {
    const grid = gridFor(100, 1);
    expect(isBorder(grid, 0, 0)).toBe(true);
    expect(isBorder(grid, grid.cols - 1, grid.rows - 1)).toBe(true);
    expect(isBorder(grid, 1, 1)).toBe(false);
  });
});
