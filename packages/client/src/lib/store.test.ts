import { beforeEach, describe, expect, it } from 'vitest';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { useStore } from './store.js';

function room(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'ABCD',
    status: 'playing',
    options: { pieces: 12, rotation: false, preview: true },
    hostId: 'moi',
    players: [],
    image: null,
    imageName: null,
    reconnectGraceMs: 60_000,
    ...overrides,
  };
}

function view(pieces: GameView['pieces']): GameView {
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

beforeEach(() => {
  useStore.getState().reset();
});

describe('applySync efface les fantômes obsolètes', () => {
  it('retire un fantôme dès que sa pièce n’est plus tenue par personne', () => {
    useStore.getState().ghost(5, 0.4, 0.4, 'toi');
    expect(useStore.getState().dragging[5]).toBeDefined();

    // Un `sync` arrive : la pièce 5 est désormais posée, heldBy est retombé
    // à `null` côté serveur (game.ts:229-230, `delete held[piece.group]`).
    useStore.getState().applySync(
      room(),
      view([
        {
          id: 5,
          col: 1,
          row: 1,
          edges: { top: 0, right: 0, bottom: 0, left: 0 },
          at: { x: 0.25, y: 1 / 3 },
          group: 5,
          placed: true,
          turn: 0,
          heldBy: null,
        },
      ]),
    );

    expect(useStore.getState().dragging[5]).toBeUndefined();
  });

  it('garde le fantôme d’une pièce toujours tenue par un autre joueur', () => {
    useStore.getState().ghost(7, 0.1, 0.1, 'toi');
    useStore.getState().applySync(
      room(),
      view([
        {
          id: 7,
          col: 0,
          row: 0,
          edges: { top: 0, right: 0, bottom: 0, left: 0 },
          at: { x: 0.1, y: 0.1 },
          group: 7,
          placed: false,
          turn: 0,
          heldBy: 'toi',
        },
      ]),
    );
    expect(useStore.getState().dragging[7]).toBeDefined();
  });

  it('refuse un `drag` arrivé après le `sync` qui a reposé la pièce', () => {
    // Le nettoyage de `applySync` ne peut rien contre un message qui arrive
    // *après* lui : le serveur diffuse les glissements à part et n'en envoie
    // qu'une partie, si bien que le dernier `drag` d'un geste double parfois
    // le `sync` du lâcher. Le fantôme entrait alors dans `dragging` sans que
    // rien ne vienne plus jamais l'en sortir — plus personne ne tient la
    // pièce, donc plus aucun `sync` ne la concerne. L'automate de la tâche 6.3
    // laissait ainsi une main d'invité posée sur une table finie.
    const posee = view([
      {
        id: 5,
        col: 1,
        row: 1,
        edges: { top: 0, right: 0, bottom: 0, left: 0 },
        at: { x: 0.25, y: 1 / 3 },
        group: 5,
        placed: true,
        turn: 0,
        heldBy: null,
      },
    ]);
    useStore.getState().applySync(room(), posee);
    useStore.getState().ghost(5, 0.9, 0.9, 'toi');

    expect(useStore.getState().dragging[5]).toBeUndefined();
  });

  it('accepte le fantôme d’une pièce que le serveur dit tenue', () => {
    useStore.getState().applySync(
      room(),
      view([
        {
          id: 7,
          col: 0,
          row: 0,
          edges: { top: 0, right: 0, bottom: 0, left: 0 },
          at: { x: 0.1, y: 0.1 },
          group: 7,
          placed: false,
          turn: 0,
          heldBy: 'toi',
        },
      ]),
    );
    useStore.getState().ghost(7, 0.3, 0.3, 'toi');

    expect(useStore.getState().dragging[7]).toBeDefined();
  });
});

describe('applySync garde l’image déjà reçue', () => {
  it('ne remplace pas l’image par null quand la table n’a pas changé', () => {
    useStore.getState().applySync(room({ image: 'data:image/png;base64,AAA' }), null);
    expect(useStore.getState().room?.image).toBe('data:image/png;base64,AAA');

    // Le sync suivant (un joueur qui rejoint, par exemple) ne la renvoie plus.
    useStore.getState().applySync(room({ image: null }), null);
    expect(useStore.getState().room?.image).toBe('data:image/png;base64,AAA');
  });

  it('efface l’image en changeant de table', () => {
    useStore.getState().applySync(room({ code: 'ABCD', image: 'data:image/png;base64,AAA' }), null);
    useStore.getState().applySync(room({ code: 'WXYZ', image: null }), null);
    expect(useStore.getState().room?.image).toBeNull();
  });
});
