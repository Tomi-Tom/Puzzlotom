/**
 * Le tiroir de tri, vu du côté du serveur.
 *
 * `Board.test.tsx` vérifie déjà que l'appui ramène la pièce au centre du cadre
 * sans la poser. Il ne regarde que le magasin — c'est-à-dire la moitié du
 * geste qui se voit tout de suite. L'autre moitié part sur le fil, et elle
 * était refusée : le serveur exige qu'une pièce soit saisie avant d'être
 * lâchée (`requireHold`, `engine/game.ts`), et le tiroir lâchait sans saisir.
 *
 * Ce fichier isole donc `act` derrière une doublure, ce que `Board.test.tsx`
 * ne peut pas faire sans aveugler ses autres tests.
 */

import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Action, GameView, RoomView } from '@puzzlotom/engine';

import { useStore } from '../lib/store.js';
import { Board } from './Board.js';

const { actions } = vi.hoisted(() => ({ actions: [] as Action[] }));

vi.mock('../lib/actions.js', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('../lib/actions.js')>();
  return {
    ...vrai,
    act: (action: Action) => actions.push(action),
    drag: () => undefined,
  };
});

function piece(overrides: Partial<GameView['pieces'][number]> = {}): GameView['pieces'][number] {
  return {
    id: 0,
    col: 0,
    row: 0,
    edges: { top: 0, right: 0, bottom: 0, left: 0 },
    at: { x: -0.8, y: -0.8 },
    group: 0,
    placed: false,
    turn: 0,
    heldBy: null,
    ...overrides,
  };
}

function game(pieces: GameView['pieces']): GameView {
  return {
    options: { pieces: 12, rotation: false, preview: true },
    grid: { cols: 4, rows: 3, cellW: 0.25, cellH: 1 / 3 },
    pieces,
    done: 0,
    total: 12,
    startedAt: 0,
    finishedAt: null,
  };
}

const ROOM: RoomView = {
  code: 'ABCD',
  status: 'playing',
  options: { pieces: 12, rotation: false, preview: true },
  hostId: 'moi',
  players: [],
  image: null,
  imageName: null,
  reconnectGraceMs: 60_000,
};

beforeEach(() => {
  actions.length = 0;
  useStore.getState().reset();
});

describe('le tiroir de tri parle au serveur comme une main', () => {
  it('saisit la pièce avant de la lâcher, sinon le serveur refuse le déplacement', () => {
    render(<Board room={ROOM} game={game([piece()])} />);
    useStore.getState().applySync(ROOM, game([piece()]));

    const tiroir = screen.getByTestId('board-tray');
    fireEvent.click(within(tiroir).getAllByRole('button')[0] as HTMLElement);

    expect(actions).toEqual([
      { type: 'grab', piece: 0 },
      { type: 'drop', piece: 0, to: { x: 0.5, y: 0.5 } },
    ]);
  });
});
