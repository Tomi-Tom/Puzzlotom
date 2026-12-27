/**
 * Reprendre sa place quand le fil revient.
 *
 * Le canal se rouvre seul, mais sur une connexion que le salon ne connaît
 * pas. Sans redemander sa place, la table s'affichait comme avant et plus
 * aucune pièce ne se posait.
 */

import { act as agir, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { RoomView } from '@puzzlotom/engine';

import App from './App.js';
import { saveToken } from './lib/identity.js';
import { socket } from './lib/socket.js';
import { useStore } from './lib/store.js';

const { reprises } = vi.hoisted(() => ({ reprises: [] as string[][] }));

vi.mock('./lib/actions.js', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('./lib/actions.js')>();
  return { ...vrai, joinTable: (code: string, nom: string) => Promise.resolve(void reprises.push([code, nom])) };
});

const ROOM: RoomView = {
  code: 'ABCD',
  status: 'lobby',
  options: { pieces: 12, rotation: false, preview: true },
  hostId: 'moi',
  players: [{ id: 'moi', name: 'Tom', connected: true, isHost: true, color: '#e8613c', placed: 0 }],
  image: null,
  imageName: null,
  reconnectGraceMs: 60_000,
};

beforeEach(() => {
  reprises.length = 0;
  useStore.getState().reset();
});

it('redemande sa place après une coupure, et ne se dit reconnecté qu’ensuite', async () => {
  saveToken('ABCD', 'jeton');
  useStore.setState({ playerId: 'moi', room: ROOM, connected: false });
  render(<App />);
  expect(screen.getByText(/connexion perdue/i)).toBeInTheDocument();
  agir(() => (socket as unknown as { fire: (nom: string) => void }).fire('connect'));
  expect(reprises).toEqual([['ABCD', 'Tom']]);
  await waitFor(() => expect(useStore.getState().connected).toBe(true));
});
