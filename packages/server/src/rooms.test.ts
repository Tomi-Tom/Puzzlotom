import { describe, expect, it } from 'vitest';

import { RoomManager } from './rooms.js';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('roomView n’envoie l’image qu’une fois par connexion', () => {
  it('la porte la première fois, plus jamais ensuite pour le même socket', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);

    expect(mgr.roomView(room, 'socket-A').image).toBe(PIXEL);
    expect(mgr.roomView(room, 'socket-A').image).toBeNull();
  });

  it('un nouveau socket la reçoit même si un autre l’a déjà reçue', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);
    mgr.roomView(room, 'socket-A');

    expect(mgr.roomView(room, 'socket-B').image).toBe(PIXEL);
  });

  it('un changement d’image la renvoie à tout le monde', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'un.png', 1);
    mgr.roomView(room, 'socket-A');

    mgr.setImage('socket-A', PIXEL, 'deux.png', 1);
    expect(mgr.roomView(room, 'socket-A').image).toBe(PIXEL);
  });
});
