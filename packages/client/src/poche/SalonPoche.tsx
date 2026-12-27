/**
 * Le salon au téléphone : le code à donner, la photo, ceux qui arrivent.
 *
 * Deux choses seulement s'y décident, et elles sont sous le pouce : inviter,
 * et commencer. Le code s'affiche en grand parce qu'on le lit à voix haute.
 */

import type { JSX } from 'react';

import type { Grid, RoomView } from '@puzzlotom/engine';
import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Bac } from '../decor/Bac.js';
import { leaveTable, startGame, updateOptions } from '../lib/actions.js';
import { Comptes } from './Comptes.js';
import { Icone } from './Icone.js';
import { inviter } from './partage.js';

export function SalonPoche({
  room,
  playerId,
  isHost,
  grid,
  onFichier,
}: {
  room: RoomView;
  playerId: string | null;
  isHost: boolean;
  grid: Grid;
  onFichier: (file: File | undefined) => void;
}): JSX.Element {
  return (
    <div className="ap ap--salon">
      <header className="ap-barre">
        <LienArcade id="TBP-008" />
        <button type="button" className="rond" onClick={() => void leaveTable()} aria-label="Quitter la table">
          <Icone nom="porte" />
        </button>
        <BoutonSon />
      </header>

      <button type="button" className="ap-code" onClick={() => void inviter(room.code)}>
        <span>
          <small>Code de la table</small>
          <b className="code">{room.code}</b>
        </span>
        <span className="carnet-inviter">
          <Icone nom="partager" /> Inviter
        </span>
      </button>

      <section className="ap-bac" aria-label="L’image">
        <Bac
          image={room.image}
          legende={room.image === null ? 'Révélateur, 20 °C' : (room.imageName ?? 'Tirage')}
          alt="L’image du puzzle"
          className="lobby-preview"
        >
          {isHost ? (
            <label className="drop-cta">
              <Icone nom="photo" />
              <span className="drop-text">Choisir une photo</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Choisir une image"
                onChange={(event) => onFichier(event.target.files?.[0])}
              />
            </label>
          ) : (
            <p className="drop-cta">
              <span className="drop-text">La feuille est encore vierge</span>
              <span className="drop-hint">L’hôte n’a pas encore choisi d’image.</span>
            </p>
          )}
        </Bac>
      </section>

      <ul className="ap-fil players" aria-label="À la table">
        {room.players.map((joueur) => (
          <li key={joueur.id} style={{ ['--c' as string]: joueur.color }}>
            <b>{joueur.name}</b>
            <span>
              {joueur.id === playerId ? 'vous' : joueur.isHost ? 'hôte' : 'invité'}
              {!joueur.connected && ', absent'}
            </span>
          </li>
        ))}
      </ul>

      <div className="ap-reglages">
        <div className="ap-comptes">
          <p>
            {isHost ? 'Pièces' : 'Pièces, au choix de l’hôte'}
            <b>
              {grid.cols} × {grid.rows}, soit {grid.cols * grid.rows}
            </b>
          </p>
          <Comptes
            valeur={room.options.pieces}
            disabled={!isHost}
            onChange={(pieces) => void updateOptions({ pieces })}
          />
        </div>
      </div>

      <div className="ap-actions">
        <button
          type="button"
          className="btn btn--primary ouvrir"
          disabled={!isHost || room.image === null}
          onClick={() => void startGame()}
        >
          {room.image === null ? 'Il faut une photo' : isHost ? 'Découper et commencer' : 'L’hôte va lancer le puzzle'}
        </button>
      </div>
    </div>
  );
}
