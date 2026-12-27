/**
 * Le salon : la photo dans le bac, le code au mur, les étiquettes au fil.
 *
 * Le salon est le même labo que l'accueil, et rien n'y change de place : le
 * bac au centre avec la photo de l'hôte, l'enseigne sous la lampe, le réglage
 * à droite. Ce qui s'ajoute, c'est le code de la table, en gros, et les
 * étiquettes de ceux qui arrivent, pincées au fil comme les tirages qui
 * sèchent.
 *
 * Un puzzle se joue très bien seul : le bouton de départ n'attend donc personne.
 * C'est la différence avec les jeux de cartes de la maison, où il faut être
 * quatre — ici, les autres sont un bonus, pas une condition.
 */

import { useEffect, useState, type JSX } from 'react';

import { gridFor, type RoomView } from '@puzzlotom/engine';

import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Bac } from '../decor/Bac.js';
import { Enseigne } from '../decor/Labo.js';
import { Minuterie } from '../decor/Minuterie.js';
import { leaveTable, sendImage, startGame, updateOptions } from '../lib/actions.js';
import { prepareImage } from '../lib/image.js';
import { invitationLink } from '../lib/router.js';
import { useStore } from '../lib/store.js';
import { usePoche } from '../poche/ecran.js';
import { SalonPoche } from '../poche/SalonPoche.js';

export function Lobby({ room }: { room: RoomView }): JSX.Element {
  const playerId = useStore((state) => state.playerId);
  const pushNotice = useStore((state) => state.pushNotice);
  const poche = usePoche();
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

  if (poche !== 'non') {
    return (
      <SalonPoche
        room={room}
        playerId={playerId}
        isHost={isHost}
        grid={grid}
        onFichier={(file) => void take(file)}
      />
    );
  }

  return (
    <div className="page page--salon">
      <header className="labo-barre">
        <LienArcade id="TBP-008" />
        <button type="button" className="btn btn--ghost btn--small" onClick={() => void leaveTable()}>
          Quitter
        </button>
        <BoutonSon />
      </header>

      <Enseigne sousTitre="Labo occupé, ne pas ouvrir la porte" />

      <main className="accueil salon">
        <section className="accueil-bac" aria-label="L’image">
          <Bac
            image={room.image}
            legende={room.image === null ? 'Révélateur, 20 °C' : (room.imageName ?? 'Tirage')}
            alt="L’image du puzzle"
            className="lobby-preview"
          >
            {isHost ? (
              /*
                Le cul-de-sac du salon : « revenez à l'accueil pour en choisir
                une », alors que la seule sortie détruisait la table et
                dispersait les joueurs déjà arrivés. L'hôte dépose son image
                ici, dans le bac, sur le même chemin que l'accueil.
              */
              <label className="drop-cta">
                <span className="drop-text">Choisir une image</span>
                <span className="drop-hint">
                  Réduite sur votre appareil, sans ses données de prise de vue.
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Choisir une image"
                  onChange={(event) => void take(event.target.files?.[0])}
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

        <div className="accueil-colonne">
          <div className="plaque-code">
            <p className="plaque-code-titre">Code de la table</p>
            <button
              type="button"
              className="code"
              onClick={() => void copy()}
              aria-label={`Code ${room.code} : copier le lien d’invitation`}
            >
              {room.code}
            </button>
            <p className="plaque-code-aide">Touchez le code pour copier le lien d’invitation</p>
          </div>

          <div className="minuterie">
            <Minuterie
              valeur={room.options.pieces}
              disabled={!isHost}
              onChange={(pieces) => void updateOptions({ pieces })}
            />
            <div className="minuterie-dit">
              {room.image === null ? (
                <p>
                  Soit <b>{grid.cols} × {grid.rows}</b> sur une image carrée.
                </p>
              ) : (
                <p>
                  Sur cette photo : <b>{grid.cols} × {grid.rows}</b>, soit{' '}
                  <b>{realCount} pièces</b>.
                </p>
              )}
              {!isHost && <p className="hint">Fixé par l’hôte.</p>}
            </div>
          </div>

          <div className="actions">
            <button
              type="button"
              className="btn btn--primary ouvrir"
              disabled={!isHost || room.image === null}
              onClick={() => void startGame()}
            >
              {room.image === null
                ? 'Il faut une image'
                : isHost
                  ? 'Découper et commencer'
                  : 'L’hôte va lancer le puzzle'}
            </button>
          </div>
        </div>

        <section className="fil-joueurs" aria-label="À la table">
          <ul className="players">
            {room.players.map((player) => (
              <li
                key={player.id}
                className="player etiquette"
                style={{ ['--c' as string]: player.color }}
              >
                <span className="etiquette-pince" aria-hidden="true" />
                <span className="player-name">
                  {player.name}
                  {player.id === playerId ? ' (vous)' : ''}
                </span>
                <span className="etiquette-detail">
                  {player.isHost ? 'hôte' : 'invité'}
                  {!player.connected && ' · absent'}
                </span>
              </li>
            ))}
          </ul>
          <p className="fil-note">
            Un puzzle se fait très bien seul. À plusieurs, tout le monde manipule les mêmes
            pièces sur la même table.
          </p>
        </section>
      </main>
    </div>
  );
}
