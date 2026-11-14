/**
 * Geste 6 — la main de l'autre, en gant de nitrile.
 *
 * On voyait la pièce d'un autre joueur se déplacer toute seule. Dans le labo,
 * chacun porte des gants de la couleur qu'il a à la table : la main entre par
 * son bord, tient la pièce entre le pouce et l'index, et son étiquette dit qui
 * c'est.
 *
 * **Ce composant est le seul abonné aux fantômes.** Le plateau s'y abonnait
 * lui-même, et chaque message `drag` d'un autre joueur — vingt par seconde et
 * par main — rerendait les cinq cents pièces : mesuré sur le banc (CPU ×4),
 * la table tombait de 60 à 8 images par seconde dès que deux autres joueurs
 * bougeaient, et à 4 avec mille pièces. Les pièces, elles, continuent d'être
 * peintes hors de React (`Board.tsx`) ; ici on ne rend que quelques gants.
 *
 * Les gants vivent **dans** le monde, à côté des pièces : ils suivent le zoom
 * et le déplacement du plateau sans calcul. L'ancien rond était posé hors du
 * monde, aux coordonnées du cadre sans la vue — il n'était au bon endroit qu'à
 * zoom un et plateau centré.
 */

import type { JSX } from 'react';

import type { RoomView } from '@puzzlotom/engine';

import { useStore } from '../lib/store.js';

/**
 * Les bords d'où entrent les mains, dans l'ordre d'arrivée à la table : en
 * face, à droite, à gauche, puis les coins. L'angle oriente le bras : zéro, il
 * descend vers le bas de l'écran.
 */
const SIEGES = [180, -90, 90, -135, 135];

export function Mains({
  room,
  frame,
  cell,
}: {
  room: RoomView;
  frame: { w: number; h: number };
  cell: { w: number; h: number };
}): JSX.Element {
  const dragging = useStore((state) => state.dragging);
  const playerId = useStore((state) => state.playerId);
  const autres = room.players.filter((player) => player.id !== playerId);
  // Un gant d'une cellule de large environ : à l'échelle des pièces qu'il tient.
  const taille = Math.min(1.25, Math.max(0.3, Math.max(cell.w, cell.h) / 120));

  return (
    <>
      {Object.entries(dragging).map(([pieceId, fantome]) => {
        const player = room.players.find((entry) => entry.id === fantome.by);
        if (player === undefined) return null;
        const siege = SIEGES[Math.max(0, autres.indexOf(player)) % SIEGES.length] ?? 180;
        // La prise est au bord de la pièce, du côté d'où vient le bras : les
        // doigts la pincent, la paume reste dehors et la pièce se voit.
        const angle = (siege * Math.PI) / 180;
        const x = fantome.x * frame.w + cell.w / 2 - Math.sin(angle) * cell.w * 0.36;
        const y = fantome.y * frame.h + cell.h / 2 + Math.cos(angle) * cell.h * 0.36;
        return (
          <div
            key={pieceId}
            data-testid={`board-cursor-${pieceId}`}
            className="board-cursor"
            style={{
              transform: `translate3d(${String(x)}px, ${String(y)}px, 0)`,
              ['--gant' as string]: player.color,
            }}
            aria-hidden="true"
          >
            <div
              className="gant"
              style={{ transform: `rotate(${String(siege)}deg) scale(${String(taille)})` }}
            >
              <Gant />
            </div>
            <span className="gant-nom">{player.name}</span>
          </div>
        );
      })}
    </>
  );
}

/**
 * Une main droite gantée vue de dessus, doigts vers le haut, la prise en (0,0).
 *
 * Le dessin vient de la maquette (`puzzlotom-da-chambre.html`) : la couleur
 * du gant est celle du joueur (`--gant`), le revers et les plis en sont une
 * version assombrie, la manche est celle d'une blouse sombre.
 */
function Gant(): JSX.Element {
  const doigts = (
    <>
      <path d="M-38 118 L-30 52 L-7 8" />
      <path d="M-22 52 L-14 12 L1 -5" />
      <path d="M6 44 L12 6" />
      <path d="M27 50 L33 18" />
      <path d="M45 64 L51 38" />
    </>
  );
  return (
    <svg className="gant-svg" width="1" height="1" viewBox="0 0 1 1" overflow="visible">
      <defs>
        <linearGradient id="gant-manche" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f1918" />
          <stop offset="0.55" stopColor="#1f1918" stopOpacity="0.85" />
          <stop offset="1" stopColor="#1f1918" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="gant-manche-ombre" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e0a05" stopOpacity="0.2" />
          <stop offset="1" stopColor="#1e0a05" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="gant-ombre" transform="translate(12,20)">
        <rect x="-64" y="150" width="128" height="230" fill="url(#gant-manche-ombre)" />
        <ellipse cx="4" cy="96" rx="58" ry="66" />
        <g strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" fill="none">
          {doigts}
        </g>
      </g>
      {/* La manche de la blouse, qui se perd dans l'ombre : un bras entier
          barrait la table d'un bord à l'autre et cachait les pièces. */}
      <rect x="-64" y="168" width="128" height="230" fill="url(#gant-manche)" />
      <rect className="gant-fonce" x="-58" y="128" width="116" height="58" rx="18" />
      <rect x="-58" y="132" width="116" height="10" rx="5" fill="rgb(255 255 255 / 0.18)" />
      <g className="gant-fonce-trait" strokeWidth="31" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {doigts}
      </g>
      <ellipse className="gant-fonce" cx="6" cy="104" rx="50" ry="54" />
      <g className="gant-trait" strokeWidth="25" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {doigts}
      </g>
      <ellipse className="gant-clair" cx="6" cy="104" rx="46" ry="50" />
      <g stroke="rgb(255 255 255 / 0.45)" strokeWidth="5" strokeLinecap="round" fill="none">
        <path d="M-27 48 L-12 14" />
        <path d="M8 40 L12 16" />
        <path d="M28 46 L32 26" />
        <path d="M-24 70 Q 4 50 36 70" />
      </g>
      <path d="M-30 118 Q 4 140 46 112" stroke="rgb(0 0 0 / 0.18)" strokeWidth="4" fill="none" />
    </svg>
  );
}
