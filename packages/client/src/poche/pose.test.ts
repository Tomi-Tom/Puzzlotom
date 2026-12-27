import { describe, expect, it } from 'vitest';

import type { PieceView } from '@puzzlotom/engine';

import {
  aCote,
  approcher,
  borner,
  cadrer,
  caseVisee,
  dansLeCadre,
  lesBlocs,
  rangDeTeinte,
  ranger,
} from './pose.js';

const GRID = { cols: 4, rows: 4, cellW: 0.25, cellH: 0.25 };

function piece(id: number, plus: Partial<PieceView> = {}): PieceView {
  return {
    id,
    col: id % 4,
    row: Math.floor(id / 4),
    edges: { top: 0, right: 0, bottom: 0, left: 0 },
    at: { x: -0.8, y: -0.8 },
    group: id,
    placed: false,
    turn: 0,
    heldBy: null,
    ...plus,
  };
}

describe('la réserve du téléphone', () => {
  it('réunit les pièces assemblées et oublie celles qui sont posées', () => {
    const blocs = lesBlocs([piece(0), piece(1, { group: 0 }), piece(2, { placed: true }), piece(5)]);
    expect(blocs.map((bloc) => bloc.pieces.map((p) => p.id))).toEqual([[0, 1], [5]]);
    expect(blocs[0]?.cols).toBe(2);
  });

  it('ne range jamais les pièces dans l’ordre de l’image, qui donnerait la solution', () => {
    const blocs = lesBlocs(Array.from({ length: 16 }, (_, id) => piece(id)));
    const ordre = ranger(blocs, 'vrac', GRID, null).map((bloc) => bloc.cle);
    expect(ordre).toHaveLength(16);
    expect(ordre).not.toEqual([...ordre].sort((a, b) => a - b));
    expect(ranger(blocs, 'vrac', GRID, null).map((bloc) => bloc.cle)).toEqual(ordre);
  });

  it('met les bords devant quand on le demande', () => {
    const blocs = lesBlocs(Array.from({ length: 16 }, (_, id) => piece(id)));
    const ordre = ranger(blocs, 'bords', GRID, null).map((bloc) => bloc.cle);
    expect(ordre.slice(12).sort((a, b) => a - b)).toEqual([5, 6, 9, 10]);
  });

  it('rapproche les teintes voisines et met les gris à part', () => {
    const bleu = rangDeTeinte(80, 120, 220);
    const ciel = rangDeTeinte(110, 150, 240);
    const rouge = rangDeTeinte(220, 40, 40);
    const gris = rangDeTeinte(128, 128, 130);
    expect(Math.abs(bleu - ciel)).toBeLessThan(Math.abs(bleu - rouge));
    expect(gris).toBeGreaterThan(Math.max(bleu, ciel, rouge));
  });

  it('ne montre sur le verre que ce qui touche le cadre', () => {
    const [dehors, dedans] = lesBlocs([piece(0), piece(1, { at: { x: 0.4, y: 0.4 } })]);
    const ou = (p: PieceView) => p.at;
    expect(dansLeCadre(dehors!, GRID, ou)).toBe(false);
    expect(dansLeCadre(dedans!, GRID, ou)).toBe(true);
  });

  it('rend une pièce à côté du cadre, jamais dedans', () => {
    for (let id = 0; id < 50; id += 1) {
      const at = aCote(GRID, id);
      expect(at.y).toBeGreaterThan(1);
      expect(at.y).toBeLessThan(2);
    }
  });
});

describe('viser au doigt', () => {
  it('prend la case la plus proche, avec un peu de tolérance au bord', () => {
    expect(caseVisee({ x: 0.3, y: 0.6 }, GRID)).toEqual({ col: 1, row: 2 });
    expect(caseVisee({ x: -0.05, y: 1.05 }, GRID)).toEqual({ col: 0, row: 3 });
    expect(caseVisee({ x: -0.2, y: 0.5 }, GRID)).toBeNull();
  });

  it('approche sans déplacer le point visé', () => {
    const vue = { zoom: 0.5, x: 20, y: 40 };
    const pres = approcher(vue, 1.5, 100, 90);
    expect((100 - pres.x) / pres.zoom).toBeCloseTo((100 - vue.x) / vue.zoom);
    expect((90 - pres.y) / pres.zoom).toBeCloseTo((90 - vue.y) / vue.zoom);
  });

  it('montre tout le cadre, et ne le laisse pas s’échapper', () => {
    const verre = { w: 390, h: 420 };
    const cadre = { w: 620, h: 413 };
    const vue = cadrer(verre, cadre);
    expect(vue.x).toBeGreaterThanOrEqual(17.9);
    expect(vue.x + cadre.w * vue.zoom).toBeLessThanOrEqual(372.1);
    const loin = borner({ ...vue, x: 5000, y: -5000 }, verre, cadre);
    expect(loin.x + cadre.w * loin.zoom).toBeLessThanOrEqual(verre.w);
    expect(loin.y).toBeGreaterThanOrEqual(0);
  });
});
