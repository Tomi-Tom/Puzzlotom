/**
 * L'état du client.
 *
 * Il y a deux natures d'information, et les confondre coûterait cher.
 *
 * **La vérité** vient du serveur : la position d'une pièce lâchée, les groupes,
 * ce qui est posé. Elle arrive par `sync` et remplace ce qu'on avait.
 *
 * **Le décor** est ce qui bouge en ce moment : la pièce qu'un autre joueur est
 * en train de glisser. Elle arrive soixante fois par seconde et n'a aucune
 * valeur au-delà de l'instant. Elle vit donc à part, dans `dragging`, et n'est
 * jamais écrite dans la liste des pièces — sans quoi chaque image de chaque
 * glissement d'un voisin déclencherait un rendu de tout le plateau.
 */

import { create } from 'zustand';

import type { GameView, PieceView, RoomView } from '@puzzlotom/engine';

export interface Notice {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

/** Une pièce qu'un autre joueur déplace en ce moment. */
export interface Ghost {
  x: number;
  y: number;
  by: string;
  at: number;
}

interface StoreState {
  connected: boolean;
  room: RoomView | null;
  game: GameView | null;
  playerId: string | null;

  /** Les glissements en cours des autres, par pièce. */
  dragging: Record<number, Ghost>;

  /** L'image de la table, déjà décodée et prête à découper. */
  image: HTMLImageElement | null;

  notices: Notice[];

  setConnected: (connected: boolean) => void;
  setPlayerId: (id: string) => void;
  applySync: (room: RoomView, game: GameView | null) => void;
  setImage: (image: HTMLImageElement | null) => void;

  ghost: (piece: number, x: number, y: number, by: string) => void;
  clearGhost: (piece: number) => void;

  /**
   * Pose une pièce localement, sans attendre le serveur.
   *
   * Le geste doit répondre à la milliseconde ; l'aller-retour ne fait que
   * confirmer. Si le serveur refuse — quelqu'un d'autre tenait la pièce — le
   * `sync` suivant remet les choses en place, et c'est le seul cas où l'on voit
   * une pièce revenir en arrière.
   */
  nudge: (pieces: number[], dx: number, dy: number) => void;

  pushNotice: (message: string, tone?: 'info' | 'error') => void;
  dropNotice: (id: number) => void;
  reset: () => void;
}

let noticeId = 0;

export const useStore = create<StoreState>((set, get) => ({
  connected: false,
  room: null,
  game: null,
  playerId: null,
  dragging: {},
  image: null,
  notices: [],

  setConnected: (connected) => set({ connected }),
  setPlayerId: (playerId) => set({ playerId }),

  applySync: (room, game) => {
    set((state) => {
      // Le serveur ne renvoie l'image qu'une fois par connexion
      // (protocol.ts) : un `sync` plus tard porte `image: null` alors que
      // la table en a une. On garde donc la dernière reçue tant que c'est
      // la même table — Lobby.tsx et Table.tsx lisent `room.image`
      // directement à chaque rendu, sans copie locale.
      const sameRoom = state.room !== null && state.room.code === room.code;
      const image = room.image ?? (sameRoom ? state.room?.image ?? null : null);
      const nextRoom = image === room.image ? room : { ...room, image };

      if (game === null) return { room: nextRoom, game };
      // Un fantôme ne doit survivre que tant que quelqu'un tient encore la
      // pièce. Sans ce nettoyage, un fantôme entre dans `dragging` et n'en
      // ressort jamais : Board.tsx le repeint dans le DOM à chaque nouveau
      // fantôme, y compris ceux de pièces posées depuis longtemps, et React
      // ne réécrit plus une pièce dont la position n'a pas changé de son
      // point de vue. C'était le P0 de l'audit : « Puzzle terminé, 12/12 »
      // sur un cadre vide, écart mesuré jusqu'à 646 px.
      const dragging = { ...state.dragging };
      for (const piece of game.pieces) {
        if (piece.heldBy === null) delete dragging[piece.id];
      }
      return { room: nextRoom, game, dragging };
    });
  },

  setImage: (image) => set({ image }),

  /**
   * Un fantôme n'entre que si quelqu'un tient encore la pièce.
   *
   * Le ménage d'`applySync` ne peut rien contre un message qui arrive *après*
   * lui, et cela arrive : les glissements voyagent à part du reste et le
   * serveur n'en diffuse qu'une partie (R52), si bien que le dernier `drag`
   * d'un geste double parfois le `sync` du lâcher. Le fantôme entrait alors
   * dans `dragging` et n'en ressortait plus jamais — plus personne ne tient la
   * pièce, donc plus aucun `sync` ne la concerne, et la main d'un joueur
   * restait posée sur une table finie.
   *
   * Tant que la vérité n'est pas connue, on accepte : c'est le cas du tout
   * premier message, où ne rien peindre serait pire.
   */
  ghost: (piece, x, y, by) => {
    const vue = get().game?.pieces.find((entry) => entry.id === piece);
    if (vue !== undefined && vue.heldBy === null) return;
    set({ dragging: { ...get().dragging, [piece]: { x, y, by, at: Date.now() } } });
  },

  clearGhost: (piece) => {
    const next = { ...get().dragging };
    delete next[piece];
    set({ dragging: next });
  },

  nudge: (pieces, dx, dy) => {
    const game = get().game;
    if (game === null) return;
    const moving = new Set(pieces);
    set({
      game: {
        ...game,
        pieces: game.pieces.map((piece) =>
          moving.has(piece.id) ? { ...piece, at: { x: piece.at.x + dx, y: piece.at.y + dy } } : piece,
        ),
      },
    });
  },

  pushNotice: (message, tone = 'info') => {
    noticeId += 1;
    const notice: Notice = { id: noticeId, message, tone };
    set({ notices: [...get().notices, notice] });
    setTimeout(() => get().dropNotice(notice.id), 3400);
  },

  dropNotice: (id) => set({ notices: get().notices.filter((notice) => notice.id !== id) }),

  reset: () => set({ room: null, game: null, playerId: null, dragging: {}, image: null }),
}));

/** Toutes les pièces d'un groupe, dans l'ordre où elles doivent se dessiner. */
export function groupPieces(game: GameView | null, group: number): PieceView[] {
  return game === null ? [] : game.pieces.filter((piece) => piece.group === group);
}

/** Le joueur qui me correspond. */
export function me(state: { room: RoomView | null; playerId: string | null }) {
  return state.room?.players.find((player) => player.id === state.playerId);
}

/** La couleur d'un joueur, pour teinter ce qu'il tient. */
export function colorOf(room: RoomView | null, id: string | null): string {
  if (id === null) return '#8a8078';
  return room?.players.find((player) => player.id === id)?.color ?? '#8a8078';
}
