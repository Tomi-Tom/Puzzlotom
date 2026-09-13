/**
 * Le salon : on attend, on regarde l'image, on lance.
 *
 * Un puzzle se joue très bien seul : le bouton de départ n'attend donc personne.
 * C'est la différence avec les jeux de cartes de la maison, où il faut être
 * quatre — ici, les autres sont un bonus, pas une condition.
 */

import { useEffect, useState, type JSX } from 'react';

import { PIECE_COUNTS, gridFor, type RoomView } from '@puzzlotom/engine';

import { LienArcade } from '@tombp/arcade';

import { leaveTable, sendImage, startGame, updateOptions } from '../lib/actions.js';
import { prepareImage } from '../lib/image.js';
import { invitationLink } from '../lib/router.js';
import { useStore } from '../lib/store.js';

export function Lobby({ room }: { room: RoomView }): JSX.Element {
  const playerId = useStore((state) => state.playerId);
  const pushNotice = useStore((state) => state.pushNotice);
  const isHost = room.players.find((player) => player.id === playerId)?.isHost === true;
  const link = invitationLink(room.code, location.origin);

  /*
   * Le vrai ratio, décodé depuis l'image reçue.
   *
   * Le salon annonçait « 8 × 6 sur une image ordinaire » quel que soit le
   * format : un ratio figé à 1,5, et un compte qui n'était celui de personne.
   * Une image carrée donne 7 × 7, soit 49 pièces — un de plus que les 48
   * demandées. C'est ce chiffre-là qui décide de la durée de la partie.
   *
   * Le carré est la valeur de départ : tant que l'image n'est pas décodée,
   * mieux vaut le cas neutre que le format le plus courant.
   *
   * Le décodage est un second passage sur une image déjà en mémoire du
   * navigateur (le `<img>` du salon la montre juste à côté) : aucun transfert
   * réseau de plus.
   */
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    if (room.image === null) return;
    let alive = true;
    const probe = new Image();
    probe.onload = () => {
      if (alive) setRatio(probe.naturalWidth / probe.naturalHeight);
    };
    probe.src = room.image;
    return () => {
      alive = false;
    };
  }, [room.image]);

  const grid = gridFor(room.options.pieces, ratio);
  const realCount = grid.cols * grid.rows;

  /** Le même chemin d'image que l'accueil, à un écran près. */
  const take = async (file: File | undefined | null): Promise<void> => {
    if (!file) return;
    try {
      const picture = await prepareImage(file);
      await sendImage(picture.data, picture.name, picture.ratio);
    } catch (error) {
      pushNotice(error instanceof Error ? error.message : 'Image refusée', 'error');
    }
  };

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
            isHost ? (
              /*
                Le cul-de-sac du salon : « revenez à l'accueil pour en choisir
                une », alors que la seule sortie détruisait la table et
                dispersait les joueurs déjà arrivés. L'hôte dépose son image
                ici, sur le même chemin que l'accueil — `prepareImage` la
                réduit et la débarrasse de ses données de prise de vue, puis
                `sendImage` l'envoie.
              */
              <label className="field">
                <span className="field-label">Choisir une image</span>
                <input
                  type="file"
                  accept="image/*"
                  className="input"
                  onChange={(event) => void take(event.target.files?.[0])}
                />
                <span className="hint">
                  Elle est réduite sur votre appareil avant d’être envoyée, et ses données de
                  prise de vue — dont le lieu — sont retirées au passage.
                </span>
              </label>
            ) : (
              <p className="hint">L’hôte n’a pas encore choisi d’image.</p>
            )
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
            {room.image === null ? (
              <>Soit {grid.cols} × {grid.rows} sur une image carrée. </>
            ) : (
              <>
                Sur votre image : {grid.cols} × {grid.rows}, soit{' '}
                <strong>{realCount} pièces</strong>. Le compte s’ajuste au format pour que les
                pièces restent carrées.{' '}
              </>
            )}
            {isHost ? '' : 'Fixé par l’hôte.'}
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
