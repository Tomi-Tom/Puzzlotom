/**
 * L'écran de jeu : le plateau, l'avancement, l'aperçu.
 *
 * Tout ce qui n'est pas le puzzle est réduit au minimum et posé sur les bords.
 * Un puzzle demande de la surface : chaque élément d'interface est de la place
 * en moins pour étaler les pièces, et c'est de la place qu'on regrette dès la
 * centième pièce.
 */

import { useEffect, useRef, useState, type JSX } from 'react';

import type { GameView, RoomView } from '@puzzlotom/engine';

import { BoutonSon, EcranFin, LienArcade } from '@tombp/arcade';

import { Board } from '../components/Board.js';
import { Tirage, useNegatif } from '../components/Tirage.js';
import { leaveTable, replayTable } from '../lib/actions.js';
import { loadImage } from '../lib/image.js';
import { useQualite } from '../lib/qualite/index.js';
import { useStore } from '../lib/store.js';
import { usePoche } from '../poche/ecran.js';
import { TablePoche } from '../poche/TablePoche.js';
import { formatDuration, nextPieceCount, summarize } from '../lib/summary.js';

/**
 * Le temps de la séquence finale avant l'écran de fin : l'éclair, la
 * pellicule qui entre, puis le passage au positif. Voir `Tirage.tsx`.
 */
const DUREE_FINAL_MS = 2700;

export function Table({ room, game }: { room: RoomView; game: GameView }): JSX.Element {
  const image = useStore((state) => state.image);
  const setImage = useStore((state) => state.setImage);
  const playerId = useStore((state) => state.playerId);
  const { mouvement } = useQualite();
  const poche = usePoche();
  /**
   * Geste 7 — le couvercle.
   *
   * Au téléphone, le couvercle de la boîte glisse depuis le bas et sait rester
   * **entrouvert** — une bande de l'image en bas de l'écran, consultable d'un
   * coup d'œil pendant qu'on joue. Sur un grand écran, la boîte est posée en
   * bas à gauche de la table lumineuse, sa photo collée sur le couvercle : on
   * la soulève d'un clic pour la voir en grand.
   *
   * Un appui l'ouvre en grand, le suivant le laisse entrouvert, le troisième
   * le referme. À la souris, le survol du bouton l'ouvre et le retrait le
   * referme — au doigt, où le survol *colle*, seul l'appui compte.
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

  // Le négatif du final se prépare dès maintenant, pendant un temps mort.
  const negatif = useNegatif(room.image);

  const summary = summarize(room, game);
  const solved = game.finishedAt !== null;
  const isHost = room.players.find((player) => player.id === playerId)?.isHost === true;

  /*
   * Le final ne se joue qu'en direct : une table déjà finie à l'ouverture
   * (reconnexion, rechargement) montre directement l'état final et l'écran de
   * fin. Pareil en mouvement réduit.
   */
  const finiAuMontage = useRef(solved);
  const [finVisible, setFinVisible] = useState(solved);
  const enDirect = solved && !finiAuMontage.current && mouvement !== 'reduit';
  useEffect(() => {
    if (!solved) {
      finiAuMontage.current = false;
      setFinVisible(false);
      return;
    }
    if (!enDirect) {
      setFinVisible(true);
      return;
    }
    const minuteur = window.setTimeout(() => setFinVisible(true), DUREE_FINAL_MS);
    return () => window.clearTimeout(minuteur);
  }, [solved, enDirect]);

  return (
    <div className={`table${solved ? ' table--finie' : ''}`}>
      {/* Au téléphone, une autre composition : le cadre et la réserve. Le
          final et l'écran de fin, plus bas, restent communs. */}
      {poche !== 'non' && <TablePoche room={room} game={game} poche={poche} />}
      {poche === 'non' && (
      <header className="table-bar">
        <div className="row table-bar-gauche">
          {/* En haut à gauche, comme dans toute la collection : c'est la
              règle de placement du cadre commun. */}
          <LienArcade id="TBP-008" />
          {/*
            La minuterie de labo : le temps qui court et les pièces posées,
            en chiffres rouges. Au téléphone, elle redevient une barre
            d'avancement compacte.
          */}
          <div className="progress minuterie-led" role="group" aria-label="Avancement">
            <span className="progress-fill" style={{ width: `${String(game.total === 0 ? 0 : Math.round((game.done / game.total) * 100))}%` }} />
            <Chrono depuis={game.startedAt} jusqua={game.finishedAt} />
            <span className="progress-text">
              {game.done} / {game.total}
            </span>
            <span className="code code--small" title="Code de la table">
              {room.code}
            </span>
          </div>
        </div>

        <div className="row table-bar-droite">
          {/* Le fil à sécher : une étiquette par joueur, pincée, avec son
              compte de pièces. La couleur du bord est celle de ses gants. */}
          <ul className="who">
            {room.players.map((player) => (
              <li
                key={player.id}
                title={`${player.name} · ${String(player.placed)} pièces`}
                style={{ ['--c' as string]: player.color }}
              >
                <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                <span className="who-name">{player.name}</span>
                <span className="who-compte">
                  {player.placed} {player.placed > 1 ? 'pièces' : 'pièce'}
                </span>
              </li>
            ))}
          </ul>
          {room.options.preview && room.image !== null && (
            <button
              type="button"
              className="btn btn--ghost btn--small voir-image"
              /*
               * Au doigt, un tap émet `mouseenter` *puis* `click` : le survol
               * ouvrait l'aperçu et le clic le refermait aussitôt. On réserve
               * donc l'ouverture au survol aux pointeurs qui savent survoler.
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
          {/* En haut à droite : la place que le paquet réserve au son. */}
          <BoutonSon />
        </div>
      </header>
      )}

      {poche === 'non' && (
      <div className="table-lumineuse">
        {image === null ? (
          <p className="waiting">Préparation de l’image…</p>
        ) : (
          <Board room={room} game={game} />
        )}
      </div>
      )}

      {poche === 'non' && room.image !== null && (
        <button
          type="button"
          data-testid="board-lid"
          className={`board-lid board-lid--${lid}`}
          aria-label="La boîte : soulever le couvercle pour la photo en grand"
          aria-expanded={lid === 'open'}
          onClick={() => setLid((current) => (current === 'open' ? 'ajar' : 'open'))}
        >
          <span className="boite-etiquette" aria-hidden="true">
            <b>Papier baryté brillant</b>
            <span>
              18 × 24, {game.total} feuilles
            </span>
          </span>
          <span className="boite-photo">
            <img src={room.image} alt="L’image complète" />
          </span>
          <span className="boite-aide" aria-hidden="true">
            Le couvercle : cliquer pour le lever
          </span>
        </button>
      )}

      {room.image !== null && (
        <Tirage
          image={room.image}
          negatif={negatif}
          etat={!solved ? 'attente' : enDirect ? 'joue' : 'fini'}
          pieces={game.total}
        />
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
      {solved && finVisible && (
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

/**
 * Le temps qui court, sur l'afficheur de la minuterie.
 *
 * Un composant à part pour que la seconde qui passe ne rerende que lui, et
 * jamais le plateau. Le départ vient du serveur : une horloge locale en
 * avance ou en retard ne doit pas afficher un temps négatif.
 */
function Chrono({ depuis, jusqua }: { depuis: number; jusqua: number | null }): JSX.Element {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    if (jusqua !== null) return;
    const minuteur = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(minuteur);
  }, [jusqua]);
  const ms = Math.max(0, (jusqua ?? maintenant) - depuis);
  const s = Math.floor(ms / 1000);
  const texte =
    s >= 3600
      ? `${String(Math.floor(s / 3600))}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
      : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return (
    <span className="led-temps" aria-label={`Temps écoulé : ${formatDuration(ms)}`}>
      {texte}
    </span>
  );
}
