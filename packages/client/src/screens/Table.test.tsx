import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { useStore } from '../lib/store.js';
import { Table } from './Table.js';

function room(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'ABCD',
    status: 'finished',
    options: { pieces: 12, rotation: false, preview: true },
    hostId: 'a',
    players: [
      { id: 'a', name: 'Ana', connected: true, isHost: true, color: '#e8613c', placed: 5 },
      { id: 'b', name: 'Bo', connected: true, isHost: false, color: '#3d8bd4', placed: 7 },
    ],
    image: null,
    imageName: null,
    reconnectGraceMs: 60_000,
    ...overrides,
  };
}

function game(overrides: Partial<GameView> = {}): GameView {
  return {
    options: { pieces: 12, rotation: false, preview: true },
    grid: { cols: 4, rows: 3, cellW: 0.25, cellH: 1 / 3 },
    pieces: [],
    done: 12,
    total: 12,
    startedAt: 0,
    finishedAt: 245_000,
    ...overrides,
  };
}

beforeEach(() => {
  useStore.getState().reset();
});

describe('l’écran de fin', () => {
  it('affiche la durée réelle et le classement par joueur', () => {
    render(<Table room={room()} game={game()} />);
    // Les noms figurent aussi dans la barre du haut : on ne lit que le
    // panneau de fin, c'est lui que la tâche 1.6 a promis de remplir.
    const panel = within(screen.getByText('Puzzle terminé').closest('.done') as HTMLElement);
    expect(panel.getByText(/4:05/)).toBeInTheDocument();
    expect(panel.getByText(/Bo · 7/)).toBeInTheDocument();
    expect(panel.getByText(/Ana · 5/)).toBeInTheDocument();
    // Le classement : celui qui a posé le plus de pièces vient en premier.
    const names = panel.getAllByRole('listitem').map((item) => item.textContent);
    expect(names).toEqual(['Bo · 7', 'Ana · 5']);
  });
});

describe('le cadre commun de la collection', () => {
  it('porte un lien vers la bonne cartouche de l’arcade', () => {
    render(<Table room={room()} game={game()} />);
    // Tous les liens vers l'arcade — la barre et l'écran de fin — rouvrent
    // le rack sur la cartouche du jeu, pas sur la première venue.
    const links = screen.getAllByRole('link', { name: /arcade/i });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('href', expect.stringContaining('TBP-008'));
    }
  });
});

describe('le bouton de son commun', () => {
  it('est posé sur la barre de la table', () => {
    render(<Table room={room()} game={game()} />);
    // Le libellé du bouton du paquet dit l'action, pas l'objet : « Couper le
    // son » quand il joue, « Réactiver le son » quand il est coupé.
    expect(screen.getByRole('button', { name: /son/i })).toBeInTheDocument();
  });
});
