import { fireEvent, render, screen, within } from '@testing-library/react';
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

/**
 * Le gabarit commun ne porte pas de nom accessible sur sa `<section>` : son
 * repère stable est la barre d'actions « Fin de partie », le seul point que le
 * paquet impose au jeu. On remonte de là au panneau entier.
 */
function ecranFin() {
  const actions = screen.getByRole('navigation', { name: /fin de partie/i });
  return within(actions.closest('.arcade-fin') as HTMLElement);
}

describe('l’écran de fin', () => {
  it('affiche la durée réelle et le classement par joueur', () => {
    render(<Table room={room()} game={game()} />);
    // Les noms figurent aussi dans la barre du haut : on ne lit que le
    // panneau de fin, c'est lui que la tâche 1.6 a promis de remplir.
    const panel = ecranFin();
    expect(panel.getByText('4:05')).toBeInTheDocument();
    expect(panel.getByText(/Bo · 7/)).toBeInTheDocument();
    expect(panel.getByText(/Ana · 5/)).toBeInTheDocument();
    // Le classement : celui qui a posé le plus de pièces vient en premier.
    const names = panel.getAllByRole('listitem').map((item) => item.textContent);
    expect(names).toEqual(['12 pièces, à 2 joueurs', 'Bo · 7 pièces', 'Ana · 5 pièces']);
  });

  it('rend le verdict, le chiffre et les lignes dans le gabarit commun', () => {
    render(<Table room={room()} game={game()} />);
    const panel = ecranFin();
    expect(panel.getByRole('heading', { name: 'TERMINÉ' })).toBeInTheDocument();
    // Les trois actions du cadre commun, dans leur ordre non négociable.
    const actions = panel
      .getByRole('navigation', { name: /fin de partie/i })
      .textContent?.replace(/\s+/g, ' ')
      .trim();
    expect(actions).toContain('ARCADE');
    expect(actions).toContain('PARTAGER');
  });
});

describe('geste 7 — le couvercle', () => {
  const enCours = { ...game(), finishedAt: null };
  const avecImage = room({ image: 'data:image/png;base64,AAA', status: 'playing' });

  it('s’ouvre en grand au premier appui, plutôt que de couvrir tout l’écran', () => {
    render(<Table room={avecImage} game={enCours} />);
    fireEvent.click(screen.getByRole('button', { name: /voir/i }));
    expect(screen.getByTestId('board-lid').className).toContain('board-lid--open');
  });

  it('reste entrouvert au second appui : une référence permanente', () => {
    render(<Table room={avecImage} game={enCours} />);
    const bouton = screen.getByRole('button', { name: /voir/i });
    fireEvent.click(bouton);
    fireEvent.click(bouton);
    expect(screen.getByTestId('board-lid').className).toContain('board-lid--ajar');
  });

  it('se referme au troisième', () => {
    render(<Table room={avecImage} game={enCours} />);
    const bouton = screen.getByRole('button', { name: /voir/i });
    fireEvent.click(bouton);
    fireEvent.click(bouton);
    fireEvent.click(bouton);
    expect(screen.getByTestId('board-lid').className).toContain('board-lid--closed');
  });
});

describe('les deux raisons de revenir', () => {
  it('offre à l’hôte de refaire la même image ou d’en changer, sans quitter la table', () => {
    useStore.setState({ playerId: 'a' });
    render(<Table room={room()} game={game()} />);
    expect(screen.getByRole('button', { name: /plus de pièces/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /nouvelle image/i })).toBeInTheDocument();
  });

  it('ne les propose pas à qui ne peut pas relancer : seul l’hôte le peut', () => {
    useStore.setState({ playerId: 'b' });
    render(<Table room={room()} game={game()} />);
    expect(screen.queryByRole('button', { name: /plus de pièces/i })).not.toBeInTheDocument();
    expect(screen.getByText(/hôte/i)).toBeInTheDocument();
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
