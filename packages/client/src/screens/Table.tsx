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

import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Board } from '../components/Board.js';
import { leaveTable } from '../lib/actions.js';
import { loadImage } from '../lib/image.js';
import { useStore } from '../lib/store.js';
import { formatDuration, summarize } from '../lib/summary.js';

export function Table({ room, game }: { room: RoomView; game: GameView }): JSX.Element {
  const image = useStore((state) => state.image);
  const setImage = useStore((state) => state.setImage);
  const [peek, setPeek] = useState(false);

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
                if (event.pointerType === 'mouse') setPeek(true);
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') setPeek(false);
              }}
              onClick={() => setPeek((current) => !current)}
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

      {peek && room.image !== null && (
        <div className="peek" onClick={() => setPeek(false)}>
          <img src={room.image} alt="L’image complète" />
        </div>
      )}

      {solved && (
        <div className="done">
          <p className="done-title">Puzzle terminé</p>
          <p className="hint">
            {game.total} pièces{room.players.length > 1 ? `, à ${String(room.players.length)} joueurs` : ', seul'}
            {summary.durationMs !== null ? ` · ${formatDuration(summary.durationMs)}` : ''}
          </p>
          {summary.scores.length > 1 && (
            <ul className="done-scores">
              {summary.scores.map((score) => (
                <li key={score.id}>
                  <span className="dot" style={{ background: score.color }} aria-hidden="true" />
                  {score.name} · {score.placed}
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <LienArcade id="TBP-008" />
            <button type="button" className="btn btn--primary" onClick={() => void leaveTable()}>
              Nouvelle table
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
