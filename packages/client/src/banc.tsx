/**
 * Le banc de mesure : la vraie table, sans serveur, au nombre de pièces voulu.
 *
 * Le serveur n'accepte que les comptes de `PIECE_COUNTS` (500 au plus). Pour
 * savoir ce que coûte le rendu à mille pièces, on fabrique une partie ici, avec
 * le moteur lui-même, et l'on monte l'écran de jeu tel quel. Rien n'est
 * simulé dans le rendu : ce sont les composants du jeu, leur feuille de style
 * et le vrai chemin du glissement.
 *
 * `banc.html?n=1000&poses=0.25&mains=2` :
 * - `n` : nombre de pièces demandé au découpage ;
 * - `poses` : part des pièces déjà à leur place ;
 * - `mains` : nombre d'autres joueurs qui traînent une pièce en rond ;
 * - `fin=1` : la partie est finie à l'ouverture (le final se joue) ;
 * - `palier` : `haut`, `moyen` ou `bas` pour imposer un palier de rendu.
 *
 * N'est construit qu'avec `PUZZLOTOM_BANC=1` : la page ne part jamais en ligne.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import {
  createGame,
  createSeededRng,
  viewFor,
  type GameView,
  type PieceCount,
  type RoomView,
} from '@puzzlotom/engine';

import '@tombp/arcade/arcade.css';
import './styles.css';
import './chambre.css';

import { qualite, type Choix } from './lib/qualite/index.js';
import { useStore } from './lib/store.js';
import { Table } from './screens/Table.js';

const params = new URLSearchParams(location.search);
const n = Number(params.get('n') ?? '500');
const poses = Number(params.get('poses') ?? '0.25');
const mains = Number(params.get('mains') ?? '2');
const fin = params.get('fin') === '1';
/** `palier=haut|moyen|bas` impose un palier ; sans lui, l'automatique du jeu. */
const palier = params.get('palier') as Choix | null;

qualite({ estCalme: () => document.querySelector('.piece--lifted') === null }).demarrer();
qualite().choisir(palier ?? 'auto');

/** Une photo fabriquée : un ciel, des collines, un lac, assez de détail pour se repérer. */
function photo(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1500;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return '';
  const ciel = ctx.createLinearGradient(0, 0, 0, 560);
  ciel.addColorStop(0, '#6b8fc9');
  ciel.addColorStop(1, '#f2c9a0');
  ctx.fillStyle = ciel;
  ctx.fillRect(0, 0, 1500, 560);
  const rng = createSeededRng(7);
  for (let couche = 0; couche < 3; couche += 1) {
    ctx.fillStyle = ['#7d6fa8', '#5a4f86', '#2f5a3f'][couche] ?? '#333';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    for (let x = 0; x <= 1500; x += 30) ctx.lineTo(x, 300 + couche * 80 + rng.next() * 120);
    ctx.lineTo(1500, 560);
    ctx.fill();
  }
  const lac = ctx.createLinearGradient(0, 560, 0, 1000);
  lac.addColorStop(0, '#8aa6d6');
  lac.addColorStop(1, '#2d3f6e');
  ctx.fillStyle = lac;
  ctx.fillRect(0, 560, 1500, 440);
  for (let i = 0; i < 400; i += 1) {
    ctx.fillStyle = `rgba(255,240,200,${String(0.2 + rng.next() * 0.5)})`;
    ctx.fillRect(650 + rng.next() * 200, 580 + rng.next() * 400, 10 + rng.next() * 40, 2);
  }
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(400, 720, 160, 26);
  return canvas.toDataURL('image/jpeg', 0.9);
}

const image = photo();
const step = createGame(
  { options: { pieces: n as PieceCount, rotation: false, preview: true }, ratio: 1.5, now: 0 },
  createSeededRng(42),
);
const view = viewFor(step.state);
const { cellW, cellH } = view.grid;
const pieces = view.pieces.map((piece, index) =>
  index / view.pieces.length < poses || fin
    ? { ...piece, placed: true, group: -1, at: { x: piece.col * cellW, y: piece.row * cellH } }
    : piece,
);
const done = pieces.filter((piece) => piece.placed).length;
const game: GameView = {
  ...view,
  pieces,
  done,
  total: pieces.length,
  startedAt: Date.now() - 754_000,
  finishedAt: fin ? Date.now() : null,
};

const couleurs = ['#3d8bd4', '#4caf7d', '#c9a227', '#8f5fb0', '#41808c'];
const noms = ['Mado', 'Jeannot', 'Lulu', 'Zoé', 'Paul'];
const room: RoomView = {
  code: 'BANC',
  status: fin ? 'finished' : 'playing',
  options: { pieces: n as PieceCount, rotation: false, preview: true },
  hostId: 'moi',
  players: [
    { id: 'moi', name: 'Tom', connected: true, isHost: true, color: '#e8613c', placed: done },
    ...noms.slice(0, mains).map((name, index) => ({
      id: `j${String(index)}`,
      name,
      connected: true,
      isHost: false,
      color: couleurs[index] ?? '#888',
      placed: index * 3,
    })),
  ],
  image,
  imageName: 'banc.jpg',
  reconnectGraceMs: 60_000,
};

useStore.setState({ playerId: 'moi', room, game, connected: true });

/*
 * Les mains des autres : chacune tient une pièce libre et la promène en rond,
 * au rythme des messages `drag` du serveur (un toutes les 50 ms).
 */
const libres = pieces.filter((piece) => !piece.placed);
const tenues = libres.slice(0, mains);
if (tenues.length > 0) {
  useStore.setState({
    game: {
      ...game,
      pieces: pieces.map((piece) => {
        const index = tenues.indexOf(piece);
        return index === -1 ? piece : { ...piece, heldBy: `j${String(index)}` };
      }),
    },
  });
  const t0 = performance.now();
  setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    tenues.forEach((piece, index) => {
      const a = t * 1.3 + index * 2;
      useStore
        .getState()
        .ghost(piece.id, 0.5 + Math.cos(a) * 0.6, 0.5 + Math.sin(a) * 0.45, `j${String(index)}`);
    });
  }, 50);
}

function Banc() {
  // Les deux mêmes abonnements que `App` : rien de plus, pour ne pas mesurer
  // un rendu que le jeu ne fait pas.
  const room = useStore((state) => state.room);
  const game = useStore((state) => state.game);
  if (room === null || game === null) return null;
  return <Table room={room} game={game} />;
}

const racine = document.getElementById('root');
if (racine !== null) {
  createRoot(racine).render(
    <StrictMode>
      <Banc />
    </StrictMode>,
  );
}
