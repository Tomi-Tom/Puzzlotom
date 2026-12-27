/**
 * La réserve : les pièces qui attendent, à portée de pouce.
 *
 * Trois gestes, et le navigateur en garde un pour lui :
 *
 * — **glisser le long** la fait défiler (défilement natif, avec son élan) ;
 * — **tirer vers le verre** décolle la pièce, et c'est le geste du jeu ;
 * — **toucher** la choisit : il reste à toucher sa place dans le cadre.
 *
 * Tenir le doigt un quart de seconde la décolle aussi, pour partir dans
 * n'importe quelle direction.
 *
 * Cinq cents pièces ne font pas cinq cents nœuds : seules celles qui passent
 * sous les yeux sont dans le document.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';

import type { Grid } from '@puzzlotom/engine';

import { Morceau } from './Morceau.js';
import type { Bloc, Taille } from './pose.js';

/** Le pas d'une pièce à l'autre : plus large qu'une pulpe. */
export const PAS = 70;
const PLACE = 62;
/** La course vers le verre qui décolle la pièce. */
const SEUIL_TIRER = 9;
const DUREE_TENIR = 260;

export function Reserve({
  blocs,
  sens,
  lignes,
  cell,
  grid,
  bords,
  choisie,
  enMain,
  onTirer,
  onToucher,
}: {
  blocs: Bloc[];
  /** `x` : une bande sous le verre ; `y` : une colonne, ou la réserve étalée. */
  sens: 'x' | 'y';
  /** Combien de pièces en travers. */
  lignes: number;
  cell: Taille;
  grid: Grid;
  bords: boolean;
  choisie: number | null;
  enMain: number | null;
  /** Absent : la réserve étalée, où l'on touche sans tirer. */
  onTirer?: ((bloc: Bloc, pointeur: number, x: number, y: number) => void) | undefined;
  onToucher: (bloc: Bloc) => void;
}): JSX.Element {
  const boite = useRef<HTMLDivElement>(null);
  const [fenetre, setFenetre] = useState({ de: 0, n: 14 });

  const mesurer = useCallback(() => {
    const noeud = boite.current;
    if (noeud === null) return;
    const pos = sens === 'x' ? noeud.scrollLeft : noeud.scrollTop;
    const long = sens === 'x' ? noeud.clientWidth : noeud.clientHeight;
    // Par paquets de trois : un défilement ne réveille React qu'à ce moment-là.
    const de = Math.max(0, Math.floor(pos / PAS / 3) * 3 - 3);
    const n = Math.ceil(long / PAS) + 9;
    setFenetre((avant) => (avant.de === de && avant.n === n ? avant : { de, n }));
  }, [sens]);

  useLayoutEffect(mesurer, [mesurer, lignes, blocs.length]);
  useEffect(() => {
    const noeud = boite.current;
    if (noeud === null || typeof ResizeObserver === 'undefined') return;
    const veille = new ResizeObserver(mesurer);
    veille.observe(noeud);
    return () => veille.disconnect();
  }, [mesurer]);

  /* --- Tirer, tenir, toucher ---------------------------------------------- */

  const essai = useRef<{ bloc: Bloc; id: number; x: number; y: number; minuteur: number } | null>(null);
  /** Le geste a pris la pièce : le clic qui suit n'est pas un toucher. */
  const prise = useRef(false);

  const oublier = useCallback(() => {
    if (essai.current !== null) window.clearTimeout(essai.current.minuteur);
    essai.current = null;
  }, []);

  const partir = useCallback(
    (x: number, y: number) => {
      const e = essai.current;
      if (e === null || onTirer === undefined) return;
      oublier();
      prise.current = true;
      onTirer(e.bloc, e.id, x, y);
    },
    [onTirer, oublier],
  );

  useEffect(() => {
    const bouger = (event: PointerEvent): void => {
      const e = essai.current;
      if (e === null || e.id !== event.pointerId) return;
      const dx = event.clientX - e.x;
      const dy = event.clientY - e.y;
      const vers = sens === 'x' ? -dy : -dx;
      const travers = sens === 'x' ? Math.abs(dx) : Math.abs(dy);
      if (vers > SEUIL_TIRER && vers > travers * 0.7) partir(event.clientX, event.clientY);
      else if (Math.hypot(dx, dy) > 14) oublier();
    };
    const lever = (event: PointerEvent): void => {
      if (essai.current?.id === event.pointerId) oublier();
    };
    window.addEventListener('pointermove', bouger);
    window.addEventListener('pointerup', lever);
    window.addEventListener('pointercancel', lever);
    return () => {
      window.removeEventListener('pointermove', bouger);
      window.removeEventListener('pointerup', lever);
      window.removeEventListener('pointercancel', lever);
      oublier();
    };
  }, [sens, partir, oublier]);

  // Une pièce décollée en tenant le doigt ne doit plus faire défiler la bande.
  useEffect(() => {
    const noeud = boite.current;
    if (noeud === null) return;
    const retenir = (event: TouchEvent): void => {
      if (prise.current && event.cancelable) event.preventDefault();
    };
    noeud.addEventListener('touchmove', retenir, { passive: false });
    return () => noeud.removeEventListener('touchmove', retenir);
  }, []);

  /* --- Le rendu ------------------------------------------------------------ */

  const rangs = Math.ceil(blocs.length / lignes);
  const visibles = blocs.slice(fenetre.de * lignes, (fenetre.de + fenetre.n) * lignes);

  return (
    <div
      ref={boite}
      className={`reserve reserve--${sens}`}
      data-testid="reserve"
      onScroll={mesurer}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="reserve-long"
        style={sens === 'x' ? { width: rangs * PAS, height: lignes * PAS } : { height: rangs * PAS, width: lignes * PAS }}
      >
        {visibles.map((bloc, i) => {
          const index = fenetre.de * lignes + i;
          const long = Math.floor(index / lignes) * PAS;
          const travers = (index % lignes) * PAS;
          const echelle =
            PLACE / Math.max((bloc.cols + 0.44) * cell.w, (bloc.rows + 0.44) * cell.h);
          const seule = bloc.pieces.length === 1;
          return (
            <button
              key={bloc.cle}
              type="button"
              data-bloc={bloc.cle}
              className={`reserve-piece${choisie === bloc.cle ? ' reserve-piece--choisie' : ''}${
                enMain === bloc.cle ? ' reserve-piece--partie' : ''
              }`}
              aria-pressed={choisie === bloc.cle}
              aria-label={
                seule ? `Pièce ${String(bloc.cle + 1)}` : `Morceau de ${String(bloc.pieces.length)} pièces`
              }
              style={{
                transform:
                  sens === 'x'
                    ? `translate(${String(long)}px, ${String(travers)}px)`
                    : `translate(${String(travers)}px, ${String(long)}px)`,
                ['--i' as string]: i,
              }}
              onPointerDown={(event) => {
                prise.current = false;
                if (onTirer === undefined || !event.isPrimary) return;
                oublier();
                const { clientX, clientY, pointerId } = event;
                essai.current = {
                  bloc,
                  id: pointerId,
                  x: clientX,
                  y: clientY,
                  minuteur: window.setTimeout(() => partir(clientX, clientY), DUREE_TENIR),
                };
              }}
              onClick={() => {
                if (prise.current) {
                  prise.current = false;
                  return;
                }
                onToucher(bloc);
              }}
            >
              <span
                className="reserve-dessin"
                style={{
                  width: bloc.cols * cell.w,
                  height: bloc.rows * cell.h,
                  transform: `translate(-50%, -50%) scale(${String(echelle)})`,
                }}
              >
                <Morceau bloc={bloc} cell={cell} grid={grid} bords={bords} />
              </span>
              {!seule && <span className="reserve-compte">{bloc.pieces.length}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
