/**
 * L'assemblage : groupes, aimantation, verrous.
 *
 * C'est ici que se joue la différence entre un puzzle et un jeu de taquin. Les
 * tests travaillent sur une petite grille et posent les pièces à la main :
 * l'intérêt n'est pas de simuler une partie, c'est de vérifier qu'une pièce
 * lâchée au bon endroit accroche, et qu'une pièce lâchée ailleurs non.
 */

import { describe, expect, it } from 'vitest';

import {
  applyAction,
  createGame,
  groupOf,
  homeOf,
  releaseAll,
  snapDistance,
} from './game.js';
import { createSeededRng } from './rng.js';
import { IllegalActionError, type GameState, type Point } from './types.js';

const ME = 'moi';
const YOU = 'toi';

function start(pieces = 12, ratio = 1): GameState {
  return createGame({ options: { pieces }, ratio, now: 1000 }, createSeededRng(42)).state;
}

/** Place une pièce à une position donnée, sans passer par le jeu. */
function put(state: GameState, id: number, at: Point): GameState {
  return {
    ...state,
    pieces: state.pieces.map((piece) => (piece.id === id ? { ...piece, at } : piece)),
  };
}

function act(state: GameState, action: Parameters<typeof applyAction>[1], by = ME): GameState {
  return applyAction(state, action, by).state;
}

describe('la découpe initiale', () => {
  it('donne autant de pièces que de cases, chacune dans son groupe', () => {
    const state = start(48, 1.5);
    expect(state.pieces).toHaveLength(state.grid.cols * state.grid.rows);
    expect(new Set(state.pieces.map((piece) => piece.group)).size).toBe(state.pieces.length);
    expect(state.done).toBe(0);
  });

  it('éparpille les pièces hors du cadre', () => {
    // Un puzzle qui démarre avec des pièces au milieu de la zone d'assemblage
    // oblige à tout dégager avant de commencer.
    const state = start(48, 1);
    const inside = state.pieces.filter(
      (piece) =>
        piece.at.x > -state.grid.cellW &&
        piece.at.x < 1 &&
        piece.at.y > -state.grid.cellH &&
        piece.at.y < 1,
    );
    expect(inside).toHaveLength(0);
  });

  it('rejoue exactement la même partie avec la même graine', () => {
    const a = createGame({ options: { pieces: 24 }, ratio: 1.5, now: 0 }, createSeededRng(7)).state;
    const b = createGame({ options: { pieces: 24 }, ratio: 1.5, now: 0 }, createSeededRng(7)).state;
    expect(a.pieces).toEqual(b.pieces);
  });

  it('ne tourne aucune pièce quand la rotation est désactivée', () => {
    const state = start(24);
    expect(state.pieces.every((piece) => piece.turn === 0)).toBe(true);
  });
});

describe('le verrou', () => {
  it('interdit à deux joueurs de tenir la même pièce', () => {
    let state = start();
    state = act(state, { type: 'grab', piece: 0 }, ME);
    expect(() => applyAction(state, { type: 'grab', piece: 0 }, YOU)).toThrow(IllegalActionError);
  });

  it('laisse reprendre une pièce qu’on tient déjà', () => {
    let state = start();
    state = act(state, { type: 'grab', piece: 0 }, ME);
    expect(() => applyAction(state, { type: 'grab', piece: 0 }, ME)).not.toThrow();
  });

  it('refuse de déplacer une pièce qu’on ne tient pas', () => {
    const state = start();
    expect(() => applyAction(state, { type: 'move', piece: 0, to: { x: 0, y: 0 } }, ME)).toThrow(
      IllegalActionError,
    );
  });

  it('rend les pièces d’un joueur qui s’en va, sans les bouger', () => {
    // Une pièce lâchée par une déconnexion reste où elle est : la renvoyer à sa
    // position d'origine effacerait le travail de celui qui la déplaçait.
    let state = start();
    state = act(state, { type: 'grab', piece: 3 }, ME);
    state = act(state, { type: 'move', piece: 3, to: { x: 0.4, y: 0.4 } }, ME);
    const before = state.pieces[3]?.at;

    const after = releaseAll(state, ME);
    expect(after.held).toEqual({});
    expect(after.pieces[3]?.at).toEqual(before);
  });
});

describe('l’aimantation au cadre', () => {
  it('pose une pièce lâchée à sa place', () => {
    let state = start(12, 1);
    const piece = state.pieces[5];
    expect(piece).toBeDefined();
    if (!piece) return;
    const home = homeOf(piece, state.grid);

    state = act(state, { type: 'grab', piece: 5 });
    const step = applyAction(state, { type: 'drop', piece: 5, to: home }, ME);

    expect(step.state.pieces[5]?.placed).toBe(true);
    expect(step.state.pieces[5]?.at).toEqual(home);
    expect(step.state.done).toBe(1);
    expect(step.events.some((event) => event.type === 'placed')).toBe(true);
  });

  it('pardonne un lâcher approximatif', () => {
    let state = start(12, 1);
    const piece = state.pieces[5];
    if (!piece) return;
    const home = homeOf(piece, state.grid);
    const near = { x: home.x + snapDistance(state.grid) * 0.7, y: home.y };

    state = act(state, { type: 'grab', piece: 5 });
    const step = applyAction(state, { type: 'drop', piece: 5, to: near }, ME);
    // Elle se recale exactement : une pièce posée de travers ne reste pas de travers.
    expect(step.state.pieces[5]?.placed).toBe(true);
    expect(step.state.pieces[5]?.at).toEqual(home);
  });

  it('ne pose pas une pièce lâchée trop loin', () => {
    let state = start(12, 1);
    const piece = state.pieces[5];
    if (!piece) return;
    const home = homeOf(piece, state.grid);
    const far = { x: home.x + snapDistance(state.grid) * 2, y: home.y };

    state = act(state, { type: 'grab', piece: 5 });
    const step = applyAction(state, { type: 'drop', piece: 5, to: far }, ME);
    expect(step.state.pieces[5]?.placed).toBe(false);
    expect(step.state.done).toBe(0);
    expect(step.state.pieces[5]?.at).toEqual(far);
  });
});

describe('l’assemblage entre pièces', () => {
  /** Deux voisines de la première ligne : 0 à gauche, 1 à sa droite. */
  function neighbours(): GameState {
    return start(12, 1);
  }

  it('réunit deux voisines lâchées côte à côte', () => {
    let state = neighbours();
    const grid = state.grid;
    // La pièce 0 est posée quelque part hors cadre, la 1 vient à sa droite.
    state = put(state, 0, { x: -0.8, y: -0.8 });
    state = act(state, { type: 'grab', piece: 1 });
    const step = applyAction(
      state,
      { type: 'drop', piece: 1, to: { x: -0.8 + grid.cellW, y: -0.8 } },
      ME,
    );

    const zero = step.state.pieces[0];
    const one = step.state.pieces[1];
    expect(one?.group).toBe(zero?.group);
    expect(step.events.some((event) => event.type === 'joined')).toBe(true);
    // Elles ne sont pas *posées* pour autant : le groupe flotte encore.
    expect(one?.placed).toBe(false);
    expect(step.state.done).toBe(0);
  });

  it('aligne exactement la pièce lâchée sur celle qui ne bougeait pas', () => {
    let state = neighbours();
    const grid = state.grid;
    state = put(state, 0, { x: -0.8, y: -0.8 });
    state = act(state, { type: 'grab', piece: 1 });
    // Lâchée un peu de travers, dans le seuil d'aimantation.
    const sloppy = { x: -0.8 + grid.cellW + snapDistance(grid) * 0.5, y: -0.8 + snapDistance(grid) * 0.4 };
    const step = applyAction(state, { type: 'drop', piece: 1, to: sloppy }, ME);

    const zero = step.state.pieces[0];
    const one = step.state.pieces[1];
    expect(one?.at.x).toBeCloseTo((zero?.at.x ?? 0) + grid.cellW, 10);
    expect(one?.at.y).toBeCloseTo(zero?.at.y ?? 0, 10);
    // Et celle qui ne bougeait pas n'a pas bougé.
    expect(zero?.at).toEqual({ x: -0.8, y: -0.8 });
  });

  it('ne réunit pas deux pièces qui ne sont pas voisines dans l’image', () => {
    let state = start(48, 1);
    const grid = state.grid;
    // La pièce 0 et une pièce d'une autre ligne, posées côte à côte.
    const far = grid.cols + 3;
    state = put(state, 0, { x: -0.8, y: -0.8 });
    state = act(state, { type: 'grab', piece: far });
    const step = applyAction(
      state,
      { type: 'drop', piece: far, to: { x: -0.8 + grid.cellW, y: -0.8 } },
      ME,
    );
    expect(step.state.pieces[far]?.group).not.toBe(step.state.pieces[0]?.group);
  });

  it('déplace tout un groupe d’un bloc', () => {
    let state = neighbours();
    const grid = state.grid;
    state = put(state, 0, { x: -0.8, y: -0.8 });
    state = act(state, { type: 'grab', piece: 1 });
    state = act(state, { type: 'drop', piece: 1, to: { x: -0.8 + grid.cellW, y: -0.8 } });

    // On saisit la pièce 0 : la 1 doit suivre, en gardant son écart.
    state = act(state, { type: 'grab', piece: 0 });
    state = act(state, { type: 'move', piece: 0, to: { x: 0.1, y: 0.1 } });

    expect(state.pieces[0]?.at).toEqual({ x: 0.1, y: 0.1 });
    expect(state.pieces[1]?.at.x).toBeCloseTo(0.1 + grid.cellW, 10);
    expect(state.pieces[1]?.at.y).toBeCloseTo(0.1, 10);
  });

  it('pose tout le groupe quand il rejoint une pièce déjà posée', () => {
    let state = neighbours();
    const grid = state.grid;
    const one = state.pieces[1];
    if (!one) return;

    // On assemble 0 et 1 hors cadre, puis on amène le groupe à sa place.
    state = put(state, 0, { x: -0.8, y: -0.8 });
    state = act(state, { type: 'grab', piece: 1 });
    state = act(state, { type: 'drop', piece: 1, to: { x: -0.8 + grid.cellW, y: -0.8 } });

    state = act(state, { type: 'grab', piece: 0 });
    const step = applyAction(state, { type: 'drop', piece: 0, to: homeOf(state.pieces[0]!, grid) }, ME);

    expect(step.state.pieces[0]?.placed).toBe(true);
    expect(step.state.pieces[1]?.placed).toBe(true);
    expect(step.state.done).toBe(2);
    expect(groupOf(step.state, step.state.pieces[0]!.group)).toHaveLength(2);
  });

  it('interdit de reprendre une pièce posée', () => {
    let state = start(12, 1);
    const piece = state.pieces[5];
    if (!piece) return;
    state = act(state, { type: 'grab', piece: 5 });
    state = act(state, { type: 'drop', piece: 5, to: homeOf(piece, state.grid) });
    expect(() => applyAction(state, { type: 'grab', piece: 5 }, ME)).toThrow(IllegalActionError);
  });
});

describe('la rotation', () => {
  it('est refusée quand l’option ne l’autorise pas', () => {
    let state = start();
    state = act(state, { type: 'grab', piece: 0 });
    expect(() => applyAction(state, { type: 'turn', piece: 0 }, ME)).toThrow(IllegalActionError);
  });

  it('tourne tout le groupe d’un quart de tour', () => {
    let state = createGame(
      { options: { pieces: 12, rotation: true }, ratio: 1, now: 0 },
      createSeededRng(3),
    ).state;
    const before = state.pieces[0]?.turn ?? 0;
    state = act(state, { type: 'grab', piece: 0 });
    state = act(state, { type: 'turn', piece: 0 });
    expect(state.pieces[0]?.turn).toBe((before + 1) % 4);
  });
});

describe('la fin de la partie', () => {
  it('enregistre le vrai instant de fin quand il est fourni à l’action', () => {
    let state = start(12, 1);
    const grid = state.grid;
    for (let id = 0; id < 11; id += 1) {
      const piece = state.pieces[id];
      if (!piece) continue;
      state = act(state, { type: 'grab', piece: id });
      state = act(state, { type: 'drop', piece: id, to: homeOf(piece, grid) });
    }
    const last = state.pieces[11];
    if (!last) throw new Error('pièce manquante');
    state = act(state, { type: 'grab', piece: 11 });
    const step = applyAction(state, { type: 'drop', piece: 11, to: homeOf(last, grid) }, ME, 6_500);

    expect(step.state.finishedAt).toBe(6_500);
    expect(step.events).toContainEqual({ type: 'solved', ms: 6_500 - state.startedAt });
  });

  it('garde l’ancien repli quand aucun instant n’est fourni', () => {
    let state = start(12, 1);
    const grid = state.grid;
    for (let id = 0; id < 11; id += 1) {
      const piece = state.pieces[id];
      if (!piece) continue;
      state = act(state, { type: 'grab', piece: id });
      state = act(state, { type: 'drop', piece: id, to: homeOf(piece, grid) });
    }
    const last = state.pieces[11];
    if (!last) throw new Error('pièce manquante');
    state = act(state, { type: 'grab', piece: 11 });
    const step = applyAction(state, { type: 'drop', piece: 11, to: homeOf(last, grid) }, ME);

    expect(step.state.finishedAt).toBe(state.startedAt + 1);
  });
});
