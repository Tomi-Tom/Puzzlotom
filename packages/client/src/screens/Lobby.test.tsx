import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { RoomView } from '@puzzlotom/engine';

import { Lobby } from './Lobby.js';

const CARRE_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function room(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'ABCD',
    status: 'lobby',
    options: { pieces: 48, rotation: false, preview: true },
    hostId: 'moi',
    players: [
      { id: 'moi', name: 'Moi', connected: true, isHost: true, color: '#e8613c', placed: 0 },
    ],
    image: CARRE_1PX,
    imageName: 'photo.png',
    reconnectGraceMs: 60_000,
    ...overrides,
  };
}

describe('le salon', () => {
  it('annonce le vrai compte de pièces sur une image carrée, pas un ratio figé à 1,5', () => {
    render(<Lobby room={room()} />);
    // 48 pièces sur un carré donnent 7 × 7, pas le 8 × 6 qu'un ratio 1,5
    // produirait. jsdom ne décode aucune image : le ratio reste donc à sa
    // valeur de départ, qui doit être le carré et non « une image ordinaire ».
    expect(screen.queryByText(/8 × 6/)).not.toBeInTheDocument();
    expect(screen.getByText(/7 × 7/)).toBeInTheDocument();
  });

  it('dit le compte réel, qui n’est pas toujours celui qu’on a demandé', () => {
    render(<Lobby room={room()} />);
    // 48 demandées, 49 découpées : c'est le second chiffre qui décide de la
    // durée de la partie, donc c'est lui qu'on annonce.
    expect(screen.getByText(/49 pièces/)).toBeInTheDocument();
  });
});
