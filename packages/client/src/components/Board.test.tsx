import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { useStore } from '../lib/store.js';
import { Board } from './Board.js';

function makePiece(overrides: Partial<GameView['pieces'][number]> = {}): GameView['pieces'][number] {
  return {
    id: 0,
    col: 0,
    row: 0,
    edges: { top: 0, right: 0, bottom: 0, left: 0 },
    at: { x: 0, y: 0 },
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
  useStore.getState().reset();
});

describe('geste 8 — la dernière pièce', () => {
  it('assombrit le plateau quand il ne reste qu’une pièce', () => {
    const pieces = [makePiece({ id: 0, placed: false }), makePiece({ id: 1, placed: true, group: 1 })];
    render(<Board room={ROOM} game={{ ...game(pieces), done: 1, total: 2 }} />);
    expect(screen.getByTestId('board-surface').className).toContain('board-surface--last');
  });

  it('ne l’assombrit pas quand il en reste deux, ni quand tout est posé', () => {
    const deux = [makePiece({ id: 0 }), makePiece({ id: 1, group: 1 })];
    const { rerender } = render(<Board room={ROOM} game={{ ...game(deux), done: 0, total: 2 }} />);
    expect(screen.getByTestId('board-surface').className).not.toContain('board-surface--last');

    rerender(<Board room={ROOM} game={{ ...game(deux), done: 2, total: 2 }} />);
    expect(screen.getByTestId('board-surface').className).not.toContain('board-surface--last');
  });
});

describe('geste 6 — la main de l’autre', () => {
  const AVEC_ZOE: RoomView = {
    ...ROOM,
    players: [
      { id: 'autre', name: 'Zoé', connected: true, isHost: false, color: '#3d8bd4', placed: 0 },
    ],
  };

  it('affiche le gant du joueur qui glisse une pièce, avec son nom', () => {
    const { rerender } = render(<Board room={AVEC_ZOE} game={game([makePiece({ heldBy: 'autre' })])} />);
    useStore.getState().ghost(0, 0.3, 0.3, 'autre');
    rerender(<Board room={AVEC_ZOE} game={game([makePiece({ heldBy: 'autre' })])} />);
    expect(screen.getByText('Zoé')).toBeInTheDocument();
  });

  it('ne montre pas de main pour un joueur qui n’est plus à la table', () => {
    const { rerender } = render(<Board room={ROOM} game={game([makePiece({ heldBy: 'parti' })])} />);
    useStore.getState().ghost(0, 0.3, 0.3, 'parti');
    rerender(<Board room={ROOM} game={game([makePiece({ heldBy: 'parti' })])} />);
    expect(screen.queryByTestId('board-cursor-0')).not.toBeInTheDocument();
  });
});

describe('geste 5 — le halo du voisin', () => {
  it('éclaire la case cible pendant un glissement', () => {
    render(<Board room={ROOM} game={game([makePiece({ heldBy: 'moi' })])} />);
    expect(screen.getByTestId('board-halo-0')).toBeInTheDocument();
  });

  it('n’éclaire rien quand personne ne tient rien', () => {
    render(<Board room={ROOM} game={game([makePiece()])} />);
    expect(screen.queryByTestId('board-halo-0')).not.toBeInTheDocument();
  });

  it('n’éclaire pas la case d’une pièce déjà posée', () => {
    render(<Board room={ROOM} game={game([makePiece({ heldBy: 'moi', placed: true })])} />);
    expect(screen.queryByTestId('board-halo-0')).not.toBeInTheDocument();
  });
});

describe('geste 4 — le soulèvement', () => {
  it('porte la classe « en main » pendant qu’elle est saisie', () => {
    render(<Board room={ROOM} game={game([makePiece()])} />);
    fireEvent.pointerDown(screen.getByTestId('piece-0'), { pointerId: 1, clientX: 0, clientY: 0 });
    expect(screen.getByTestId('piece-0').className).toContain('piece--lifted');
  });
});

describe('geste 3 — la tranche', () => {
  it('porte une tranche de carton tant qu’elle n’est pas posée', () => {
    render(<Board room={ROOM} game={game([makePiece({ placed: false })])} />);
    expect(screen.getByTestId('piece-0').className).toContain('piece--edge');
  });

  it('la perd une fois posée : on lit l’avancement sans compter', () => {
    render(<Board room={ROOM} game={game([makePiece({ placed: true })])} />);
    expect(screen.getByTestId('piece-0').className).not.toContain('piece--edge');
  });
});

describe('geste 1 — la découpe', () => {
  it('montre l’image entière avant de révéler les pièces, au tout premier montage', () => {
    useStore.setState({ image: { src: 'data:image/png;base64,AAA' } as never });
    render(<Board room={ROOM} game={game([makePiece()])} />);
    expect(screen.getByTestId('board-intro')).toBeInTheDocument();
  });

  it('ne la rejoue pas au retour d’une reconnexion en cours de partie', () => {
    useStore.setState({ image: { src: 'data:image/png;base64,AAA' } as never });
    const started = { ...game([makePiece({ placed: true })]), done: 1 };
    render(<Board room={ROOM} game={started} />);
    expect(screen.queryByTestId('board-intro')).not.toBeInTheDocument();
  });
});

describe('les aides du plateau', () => {
  it('nomme ses commandes : Calque, Trame, Bords d’abord', () => {
    render(<Board room={ROOM} game={game([makePiece()])} />);
    expect(screen.getByRole('button', { name: /calque/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /trame/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /bords d.abord/i })).toBeInTheDocument();
  });

  it('« Bords d’abord » n’éclaire que les pièces de contour', () => {
    // Sur une grille 4 × 3, (0, 0) touche le cadre et (1, 1) non.
    const border = makePiece({ id: 0, col: 0, row: 0 });
    const inner = makePiece({ id: 1, col: 1, row: 1, group: 1 });
    render(<Board room={ROOM} game={game([border, inner])} />);
    fireEvent.click(screen.getByRole('button', { name: /bords d.abord/i }));
    expect(screen.getByTestId('piece-0').className).toContain('piece--border-hint');
    expect(screen.getByTestId('piece-1').className).not.toContain('piece--border-hint');
  });
});

describe('le tiroir de tri', () => {
  it('donne une commande par pièce encore libre, pour qu’aucune ne reste hors de portée', () => {
    // Sous 600 px, le hors-champ est inatteignable sans naviguer : chaque
    // pièce libre a son bouton dans le tiroir. L'affichage, lui, est purement
    // CSS — jsdom ne l'évalue pas, et c'est voulu (pas de logique JS sur la
    // largeur de la fenêtre).
    render(<Board room={ROOM} game={game([makePiece(), makePiece({ id: 1, col: 1, group: 1 })])} />);
    const tiroir = screen.getByTestId('board-tray');
    expect(tiroir).toBeInTheDocument();
    expect(within(tiroir).getAllByRole('button')).toHaveLength(2);
  });

  it('ramène la pièce dans le cadre au lieu de l’y poser', () => {
    render(<Board room={ROOM} game={game([makePiece({ at: { x: -0.8, y: -0.8 } })])} />);
    useStore.getState().applySync(ROOM, game([makePiece({ at: { x: -0.8, y: -0.8 } })]));

    const tiroir = screen.getByTestId('board-tray');
    fireEvent.click(within(tiroir).getAllByRole('button')[0] as HTMLElement);

    // La pièce a bougé vers le centre du cadre — mais elle n'est pas posée :
    // l'aimantation reste au lâcher, elle appartient au serveur.
    const piece = useStore.getState().game?.pieces[0];
    expect(piece?.at).toEqual({ x: 0.5, y: 0.5 });
    expect(piece?.placed).toBe(false);
  });
});

/** Les fantômes se peignent à l'image suivante : on l'attend. */
const uneImage = (): Promise<void> => new Promise((fin) => requestAnimationFrame(() => fin()));

describe('le fantôme de glissement (régression P0)', () => {
  it('ne reste pas peint dans le DOM une fois la pièce posée', async () => {
    const { rerender } = render(<Board room={ROOM} game={game([makePiece({ heldBy: 'autre' })])} />);
    const node = screen.getByTestId('piece-0');
    const homeTransform = node.style.transform;

    // Un fantôme arrive : l'abonnement de Board le peint directement dans
    // le DOM, hors de React (voir « Ce qu'il ne faut PAS casser »).
    useStore.getState().ghost(0, 0.9, 0.9, 'autre');
    await uneImage();
    expect(node.style.transform).not.toBe(homeTransform);

    // Le serveur confirme que la pièce est posée, à la position que React
    // connaît déjà : `applySync` (tâche 1.1) efface le fantôme, et Board
    // repeint la pièce chez elle — React, lui, ne réécrirait rien, puisque
    // de son point de vue la position n'a pas changé. Sans ce repeint, le
    // nœud garderait la position peinte ci-dessus pour toujours — c'était
    // exactement le P0 mesuré (« Puzzle terminé, 12/12 », cadre vide,
    // écart jusqu'à 646 px).
    const placed = makePiece({ placed: true, heldBy: null });
    useStore.getState().applySync(ROOM, game([placed]));
    rerender(<Board room={ROOM} game={game([placed])} />);
    await uneImage();

    expect(node.style.transform).toBe(homeTransform);
  });

  it('n’est pas repeint par le fantôme suivant une fois la pièce relâchée', async () => {
    // Le scénario exact de l'audit : une pièce posée par l'autre, puis un
    // nouveau glissement ailleurs. Avant la tâche 1.1, le fantôme de la
    // première pièce restait dans `dragging`, et chaque nouveau fantôme la
    // repeignait à l'ancienne position — que React ne corrigeait plus.
    // Chaque pièce dans son propre groupe, comme au départ d'une vraie partie.
    const held = [makePiece({ id: 0, heldBy: 'autre' }), makePiece({ id: 1, col: 1, group: 1, at: { x: 0.25, y: 0 } })];
    const { rerender } = render(<Board room={ROOM} game={game(held)} />);
    useStore.getState().ghost(0, 0.9, 0.9, 'autre');
    await uneImage();

    const settled = [
      makePiece({ id: 0, placed: true, at: { x: 0.1, y: 0.1 } }),
      makePiece({ id: 1, col: 1, group: 1, at: { x: 0.25, y: 0 }, heldBy: 'autre' }),
    ];
    useStore.getState().applySync(ROOM, game(settled));
    rerender(<Board room={ROOM} game={game(settled)} />);
    const node = screen.getByTestId('piece-0');
    const homeTransform = node.style.transform;

    useStore.getState().ghost(1, 0.8, 0.8, 'autre');
    await uneImage();

    expect(screen.getByTestId('piece-1').style.transform).not.toBe(homeTransform);
    expect(node.style.transform).toBe(homeTransform);
  });
});
