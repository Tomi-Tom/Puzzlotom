/**
 * L'écran de jeu : le plateau, l'avancement, l'aperçu.
 *
 * Tout ce qui n'est pas le puzzle est réduit au minimum et posé sur les bords.
 * Un puzzle demande de la surface : chaque élément d'interface est de la place
 * en moins pour étaler les pièces, et c'est de la place qu'on regrette dès la
 * centième pièce.
 */

import { useEffect, useState, type JSX } from 'react';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { BoutonSon, EcranFin, LienArcade } from '@tombp/arcade';

import { Board } from '../components/Board.js';
import { leaveTable, replayTable } from '../lib/actions.js';
import { loadImage } from '../lib/image.js';
import { useStore } from '../lib/store.js';
import { formatDuration, nextPieceCount, summarize } from '../lib/summary.js';

export function Table({ room, game }: { room: RoomView; game: GameView }): JSX.Element {
  const image = useStore((state) => state.image);
  const setImage = useStore((state) => state.setImage);
  const playerId = useStore((state) => state.playerId);
  /**
   * Geste 7 — le couvercle.
   *
   * L'aperçu était une surimpression plein écran : on la regardait, on la
   * fermait, on avait déjà oublié. Le couvercle de la boîte glisse depuis le
   * bas et sait rester **entrouvert** — une bande de l'image en bas de
   * l'écran, consultable d'un coup d'œil pendant qu'on joue, sans rien fermer.
   *
   * Un appui l'ouvre en grand, le suivant le laisse entrouvert, le troisième
   * le referme. À la souris, le survol l'ouvre et le retrait le referme, comme
   * l'ancien aperçu — au doigt, où le survol *colle*, seul l'appui compte.
   */
  const [lid, setLid] = useState<'closed' | 'open' | 'ajar'>('closed');

  // L'image arrive encodée dans la vue de table ; on la décode une fois, et
  // toutes les pièces s'y réfèrent ensuite.
  useEffect(() => {
    if (room.image === null) return;
    let alive = true;
    void loadImage(room.image).then((decoded) => {
      if (alive) setImage(decoded);
    });
    return () => {
      alive = false;
    };
  }, [room.image, setImage]);

  const percent = game.total === 0 ? 0 : Math.round((game.done / game.total) * 100);
  const summary = summarize(room, game);
  const solved = game.finishedAt !== null;
  const isHost = room.players.find((player) => player.id === playerId)?.isHost === true;

  return (
    <div className="table">
      <header className="table-bar">
        <div className="row">
          {/* En haut à gauche, comme dans toute la collection : c'est la
              règle de placement du cadre commun. */}
          <LienArcade id="TBP-008" />
          <span className="code code--small">{room.code}</span>
          <span className="progress">
            <span className="progress-fill" style={{ width: `${String(percent)}%` }} />
            <span className="progress-text">
              {game.done} / {game.total}
            </span>
          </span>
        </div>

        <div className="row">
          <ul className="who">
            {room.players.map((player) => (
              <li key={player.id} title={`${player.name} · ${String(player.placed)} pièces`}>
                <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                <span className="who-name">{player.name}</span>
              </li>
            ))}
          </ul>
          {room.options.preview && room.image !== null && (
            <button
              type="button"
              className="btn btn--ghost btn--small"
              /*
               * Au doigt, un tap émet `mouseenter` *puis* `click` : le survol
               * ouvrait l'aperçu et le clic le refermait aussitôt, si bien que
               * le bouton ne faisait rien du tout sur téléphone. On réserve
               * donc l'ouverture au survol aux pointeurs qui savent survoler,
               * et le tap redevient une bascule franche.
               */
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') setLid('open');
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') setLid('closed');
              }}
              onClick={() =>
                setLid((current) =>
                  current === 'closed' ? 'open' : current === 'open' ? 'ajar' : 'closed',
                )
              }
            >
              <span className="au-large">Voir l’</span>image
            </button>
          )}
          <button type="button" className="btn btn--ghost btn--small" onClick={() => void leaveTable()}>
            Quitter
          </button>
          {/*
            En haut à droite, en bout de la rangée de droite : c'est la place
            que le paquet réserve au son dans les onze jeux. Il est autonome —
            il pose lui-même l'amorce audio sur le premier geste — et il n'y a
            encore rien à couper : les bruitages arrivent à la tâche 5.16.
          */}
          <BoutonSon />
        </div>
      </header>

      {image === null ? (
        <p className="waiting">Préparation de l’image…</p>
      ) : (
        <Board room={room} game={game} />
      )}

      {room.image !== null && (
        <div
          data-testid="board-lid"
          className={`board-lid board-lid--${lid}`}
          onClick={() => setLid((current) => (current === 'open' ? 'ajar' : 'open'))}
        >
          <img src={room.image} alt="L’image complète" />
        </div>
      )}

      {/*
        Le gabarit commun de la collection : verdict, chiffre, trois lignes,
        puis REJOUER · ARCADE · PARTAGER dans cet ordre-là. Le contenu reste
        celui que la tâche 1.6 a mesuré — la durée réelle et le classement — il
        change seulement de support.

        `surRejouer` est absent, et le paquet fait alors disparaître son bouton
        REJOUER. C'est voulu : rejouer *à l'identique* n'a aucun sens pour un
        puzzle — on connaît l'image. Les deux rejeux qui en ont un sont propres
        au jeu et vivent dans le contenu libre, sous les trois lignes.
      */}
      {solved && (
        <EcranFin
          id="TBP-008"
          verdict="TERMINÉ"
          // Le son de fin appartient au cadre commun : `<EcranFin>` le joue
          // lui-même. « TERMINÉ » se déduirait en neutre, alors qu'un puzzle
          // fini est une victoire — on le lui dit.
          couleur="gagne"
          chiffre={
            summary.durationMs !== null
              ? formatDuration(summary.durationMs)
              : `${String(game.total)} pièces`
          }
          lignes={[
            `${String(game.total)} pièces${room.players.length > 1 ? `, à ${String(room.players.length)} joueurs` : ', seul'}`,
            ...summary.scores.map((score) => `${score.name} · ${String(score.placed)} pièces`),
          ]}
          actions={[{ libelle: 'NOUVELLE TABLE', surClic: () => void leaveTable() }]}
        >
          {/*
            Deux raisons de revenir, et aucune ne détruit la table : les mêmes
            joueurs restent assis. « Plus de pièces » reprend la photo qu'on
            vient de finir au cran au-dessus ; « Nouvelle image » renvoie au
            salon, où l'hôte en dépose une autre.

            Seul l'hôte relance — le serveur le refuse aux autres. Plutôt que
            de leur montrer deux boutons qui échoueront, on leur dit qui attend.
          */}
          {isHost ? (
            <div className="row fin-rejeu">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() =>
                  void replayTable({ pieces: nextPieceCount(room.options.pieces) })
                }
              >
                Même image, plus de pièces
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => void replayTable({ newImage: true })}
              >
                Nouvelle image
              </button>
            </div>
          ) : (
            <p className="hint">L’hôte peut relancer la table sans que personne ne la quitte.</p>
          )}
        </EcranFin>
      )}
    </div>
  );
}
