/**
 * Le salon : on attend, on regarde l'image, on lance.
 *
 * Un puzzle se joue très bien seul : le bouton de départ n'attend donc personne.
 * C'est la différence avec les jeux de cartes de la maison, où il faut être
 * quatre — ici, les autres sont un bonus, pas une condition.
 */

import { type JSX } from 'react';

import { PIECE_COUNTS, gridFor, type RoomView } from '@puzzlotom/engine';

import { LienArcade } from '@tombp/arcade';

import { leaveTable, startGame, updateOptions } from '../lib/actions.js';
import { invitationLink } from '../lib/router.js';
import { useStore } from '../lib/store.js';

export function Lobby({ room }: { room: RoomView }): JSX.Element {
  const playerId = useStore((state) => state.playerId);
  const pushNotice = useStore((state) => state.pushNotice);
  const isHost = room.players.find((player) => player.id === playerId)?.isHost === true;
  const link = invitationLink(room.code, location.origin);

  const ratio = 1.5;
  const grid = gridFor(room.options.pieces, ratio);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link);
      pushNotice('Lien copié.');
    } catch {
      pushNotice(`Lien : ${link}`);
    }
  };

  return (
    <div className="page">
      <main className="sheet">
        <header className="lobby-head">
          <div>
            <p className="eyebrow">Code de la table</p>
            <button type="button" className="code" onClick={() => void copy()}>
              {room.code}
            </button>
            <p className="hint">Touchez le code pour copier le lien d’invitation</p>
          </div>
          <div className="row">
            <LienArcade id="TBP-008" />
            <button type="button" className="btn btn--ghost btn--small" onClick={() => void leaveTable()}>
              Quitter
            </button>
          </div>
        </header>

        <section className="card">
          <h2 className="card-title">L’image</h2>
          {room.image === null ? (
            <p className="hint">
              {isHost
                ? 'Aucune image pour l’instant — revenez à l’accueil pour en choisir une.'
                : 'L’hôte n’a pas encore choisi d’image.'}
            </p>
          ) : (
            <>
              <img className="lobby-preview" src={room.image} alt="L’image du puzzle" />
              <p className="hint">{room.imageName}</p>
            </>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Les pièces</h2>
          <div className="chips">
            {PIECE_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                disabled={!isHost}
                className={`chip${room.options.pieces === count ? ' chip--on' : ''}`}
                onClick={() => void updateOptions({ pieces: count })}
              >
                {count}
              </button>
            ))}
          </div>
          <p className="hint">
            Soit {grid.cols} × {grid.rows} sur une image ordinaire. {isHost ? '' : 'Fixé par l’hôte.'}
          </p>
        </section>

        <section className="card">
          <h2 className="card-title">À la table</h2>
          <ul className="players">
            {room.players.map((player) => (
              <li key={player.id} className="player">
                <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                <span className="player-name">
                  {player.name}
                  {player.id === playerId ? ' (vous)' : ''}
                </span>
                {player.isHost && <span className="badge">hôte</span>}
                {!player.connected && <span className="badge badge--away">absent</span>}
              </li>
            ))}
          </ul>
          <p className="hint">
            Un puzzle se fait très bien seul. À plusieurs, tout le monde manipule les mêmes
            pièces sur la même table.
          </p>
        </section>

        <button
          type="button"
          className="btn btn--primary"
          disabled={!isHost || room.image === null}
          onClick={() => void startGame()}
        >
          {room.image === null
            ? 'Il faut une image'
            : isHost
              ? 'Découper et commencer'
              : 'L’hôte va lancer le puzzle'}
        </button>
      </main>
    </div>
  );
}
