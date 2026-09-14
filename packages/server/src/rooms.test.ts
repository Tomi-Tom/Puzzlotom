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

describe('replay garde la table et les joueurs', () => {
  it('remet la table en jeu avec la même image et plus de pièces', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);
    mgr.start('socket-A');
    // Termine artificiellement la partie pour atteindre l'état requis.
    room.status = 'finished';

    mgr.replay('socket-A', { pieces: 24, keepImage: true });

    expect(room.status).toBe('playing');
    expect(room.options.pieces).toBe(24);
    expect(room.players).toHaveLength(1);
    expect(room.image).toBe(PIXEL);
  });

  it('vide l’image et repasse au salon pour « nouvelle image »', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);
    mgr.start('socket-A');
    room.status = 'finished';

    mgr.replay('socket-A', { keepImage: false });

    expect(room.status).toBe('lobby');
    expect(room.image).toBeNull();
    expect(room.players).toHaveLength(1);
  });

  it('remet les scores à zéro : c’est une nouvelle partie, pas une suite', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);
    mgr.start('socket-A');
    room.status = 'finished';
    const host = room.players[0];
    if (host !== undefined) host.placed = 9;

    mgr.replay('socket-A', { keepImage: true });

    expect(room.players[0]?.placed).toBe(0);
  });

  it('refuse un rejeu qui ne vient pas de l’hôte, ou sur une partie en cours', () => {
    const mgr = new RoomManager();
    const { room } = mgr.createRoom('Hôte', { pieces: 12 }, 'socket-A');
    mgr.setImage('socket-A', PIXEL, 'photo.png', 1);
    mgr.start('socket-A');

    // La partie n'est pas finie.
    expect(() => mgr.replay('socket-A', { keepImage: true })).toThrow();

    room.status = 'finished';
    mgr.joinRoom(room.code, 'Invité', undefined, 'socket-B');
    expect(() => mgr.replay('socket-B', { keepImage: true })).toThrow();
  });
});

/**
 * Le mélange ne doit rien à l'horloge.
 *
 * Mesuré contre le Durable Object de production : `Date.now()` y est figé —
 * zéro milliseconde de temps serveur pour neuf secondes de temps réel — parce
 * qu'un Worker n'avance son horloge qu'après une entrée-sortie, et que celui-ci
 * n'en fait aucune. Deux tables ouvertes dans le même objet recevaient donc la
 * même graine, c'est-à-dire exactement le même puzzle.
 *
 * On simule ici cette horloge arrêtée : c'est la seule façon de reproduire en
 * local un défaut qui ne se voit qu'en ligne.
 */
describe('le mélange ne dépend pas de l’horloge', () => {
  const positions = (mgr: RoomManager, socket: string): string => {
    const room = mgr.locate(socket)?.room;
    return (room?.game?.pieces ?? []).map((piece) => `${piece.at.x},${piece.at.y}`).join(' ');
  };

  it('deux parties tirées à la même milliseconde ne se ressemblent pas', () => {
    const horloge = Date.now;
    Date.now = () => 1_700_000_000_000;
    try {
      const un = new RoomManager();
      un.createRoom('Hôte', { pieces: 48 }, 'socket-A');
      un.setImage('socket-A', PIXEL, 'photo.png', 1);
      un.start('socket-A');

      const deux = new RoomManager();
      deux.createRoom('Hôte', { pieces: 48 }, 'socket-B');
      deux.setImage('socket-B', PIXEL, 'photo.png', 1);
      deux.start('socket-B');

      expect(positions(un, 'socket-A')).not.toBe(positions(deux, 'socket-B'));
    } finally {
      Date.now = horloge;
    }
  });
});
