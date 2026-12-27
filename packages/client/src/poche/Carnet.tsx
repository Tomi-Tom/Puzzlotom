/**
 * Le carnet du labo : tout ce qu'on consulte ou règle une fois.
 *
 * Les joueurs, le code, les aides, le rendu et la sortie ne servent pas à
 * décider quelle pièce poser : ils quittent l'écran de jeu et attendent ici,
 * à un appui.
 */

import { useState, type JSX } from 'react';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { ChoixRendu } from '../components/ChoixRendu.js';
import { leaveTable } from '../lib/actions.js';
import { useStore } from '../lib/store.js';
import { Feuille } from './Feuille.js';
import { Icone } from './Icone.js';
import { inviter } from './partage.js';

export function Carnet({
  room,
  game,
  calque,
  trame,
  onCalque,
  onTrame,
  onZoom,
  onToutVoir,
  onFermer,
}: {
  room: RoomView;
  game: GameView;
  calque: boolean;
  trame: boolean;
  onCalque: () => void;
  onTrame: () => void;
  onZoom: (facteur: number) => void;
  onToutVoir: () => void;
  onFermer: () => void;
}): JSX.Element {
  const playerId = useStore((state) => state.playerId);
  const [sur, setSur] = useState(false);
  return (
    <Feuille titre="Le carnet du labo" onFermer={onFermer}>
      <button type="button" className="carnet-code" onClick={() => void inviter(room.code)}>
        <span>
          <small>Table</small>
          <b className="code--small">{room.code}</b>
        </span>
        <span className="carnet-inviter">
          <Icone nom="partager" /> Inviter
        </span>
      </button>

      <ul className="carnet-joueurs">
        {room.players.map((joueur) => (
          <li key={joueur.id} style={{ ['--c' as string]: joueur.color }}>
            <b>
              {joueur.name}
              {joueur.id === playerId ? ' (vous)' : ''}
            </b>
            <span>
              {joueur.connected ? '' : 'absent · '}
              {joueur.placed} {joueur.placed > 1 ? 'pièces posées' : 'pièce posée'}
            </span>
          </li>
        ))}
      </ul>

      <div className="carnet-aides">
        <button type="button" aria-pressed={calque} onClick={onCalque}>
          <b>Calque</b>
          <span>La photo, très pâle, sous le cadre</span>
        </button>
        <button type="button" aria-pressed={trame} onClick={onTrame}>
          <b>Trame</b>
          <span>Les cases encore vides ({game.total - game.done})</span>
        </button>
      </div>

      <div className="carnet-vue" role="group" aria-label="Taille du cadre">
        <button type="button" onClick={() => onZoom(1 / 1.35)} aria-label="Réduire">
          −
        </button>
        <button type="button" onClick={onToutVoir}>
          Tout voir
        </button>
        <button type="button" onClick={() => onZoom(1.35)} aria-label="Agrandir">
          +
        </button>
      </div>
      <ChoixRendu className="carnet-rendu" />

      <button
        type="button"
        className={`carnet-quitter${sur ? ' sur' : ''}`}
        onClick={() => {
          if (sur) void leaveTable();
          else setSur(true);
        }}
      >
        <Icone nom="porte" /> {sur ? 'Toucher encore pour quitter' : 'Quitter la table'}
      </button>
    </Feuille>
  );
}
