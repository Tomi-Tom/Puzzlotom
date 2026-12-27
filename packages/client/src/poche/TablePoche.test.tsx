/**
 * La table du téléphone, côté serveur : ce que la main envoie vraiment.
 *
 * jsdom ne mesure rien et n'a pas de doigt ; les gestes sont joués ailleurs,
 * dans un vrai navigateur. On tient ici ce qui se décide : ce qui part sur le
 * fil, et ce que la réserve montre.
 */

import { act as agir, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Action, GameView, RoomView } from '@puzzlotom/engine';

import { useStore } from '../lib/store.js';
import { TablePoche } from './TablePoche.js';

const { actions } = vi.hoisted(() => ({ actions: [] as Action[] }));

vi.mock('../lib/actions.js', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('../lib/actions.js')>();
  return { ...vrai, act: (action: Action) => actions.push(action), drag: () => undefined };
});

function piece(id: number, plus: Partial<GameView['pieces'][number]> = {}): GameView['pieces'][number] {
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

function partie(pieces: GameView['pieces']): GameView {
  return {
    options: { pieces: 12, rotation: false, preview: true },
    grid: { cols: 4, rows: 3, cellW: 0.25, cellH: 1 / 3 },
    pieces,
    done: pieces.filter((entree) => entree.placed).length,
    total: pieces.length,
    startedAt: 0,
    finishedAt: null,
  };
}

const ROOM: RoomView = {
  code: 'ABCD',
  status: 'playing',
  options: { pieces: 12, rotation: false, preview: true },
  hostId: 'moi',
  players: [{ id: 'moi', name: 'Moi', connected: true, isHost: true, color: '#e8613c', placed: 0 }],
  image: null,
  imageName: null,
  reconnectGraceMs: 60_000,
};

beforeEach(() => {
  actions.length = 0;
  useStore.getState().reset();
  useStore.setState({ playerId: 'moi', connected: true });
});

const douze = (): GameView['pieces'] => Array.from({ length: 12 }, (_, id) => piece(id));

describe('la réserve', () => {
  it('garde ce qui attend, et laisse sur le verre ce qui est dans le cadre', () => {
    const pieces = douze();
    pieces[3] = piece(3, { at: { x: 0.4, y: 0.4 } });
    pieces[5] = piece(5, { placed: true, at: { x: 0.25, y: 1 / 3 } });
    render(<TablePoche room={ROOM} game={partie(pieces)} poche="debout" />);
    // Le compte se lit sur le bouton : la bande, elle, ne monte que ce qui passe
    // sous les yeux, et jsdom n'a pas de largeur.
    expect(screen.getByRole('button', { name: /étaler la réserve : 10 à poser/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pièce 4' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-surverre="3"]')).not.toBeNull();
  });

  it('dit où va la pièce seulement quand on l’a choisie, comme au PC', () => {
    render(<TablePoche room={ROOM} game={partie(douze())} poche="debout" />);
    expect(screen.queryByTestId('halo-6')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pièce 7' }));
    expect(screen.getByTestId('halo-6')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/touche/i);
  });

  it('reste atteignable mais inerte pendant une coupure', () => {
    render(<TablePoche room={ROOM} game={partie(douze())} poche="debout" />);
    agir(() => useStore.setState({ connected: false }));
    expect(screen.getByRole('alert')).toHaveTextContent(/courant/i);
    expect(screen.getByRole('button', { name: /carnet/i })).toBeInTheDocument();
  });
});

describe('le carnet', () => {
  it('garde les aides, les joueurs et la sortie, qui demande deux touchers', () => {
    render(<TablePoche room={ROOM} game={partie(douze())} poche="debout" />);
    fireEvent.click(screen.getByRole('button', { name: /carnet/i }));
    const carnet = screen.getByRole('dialog');
    expect(within(carnet).getByText('ABCD')).toBeInTheDocument();
    expect(within(carnet).getByText(/Moi \(vous\)/)).toBeInTheDocument();
    for (const nom of [/calque/i, /trame/i, /tout voir/i, /rendu/i]) {
      expect(within(carnet).getByRole('button', { name: nom })).toBeInTheDocument();
    }
    fireEvent.click(within(carnet).getByRole('button', { name: /quitter la table/i }));
    expect(within(carnet).getByRole('button', { name: /encore pour quitter/i })).toBeInTheDocument();
  });
});
