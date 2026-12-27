/**
 * Un morceau de puzzle : une pièce, ou plusieurs déjà assemblées.
 *
 * Le même dessin sert à la réserve, au verre et à la main : une pièce ne
 * change pas d'aspect en passant de l'un à l'autre, elle change d'échelle. Le
 * contour est un `path()` en pixels du cadre : aucun nœud SVG par pièce, et
 * rien à recalculer quand on zoome.
 */

import { memo, type JSX } from 'react';

import { isBorder, type Grid } from '@puzzlotom/engine';

import { BOX, OVER, piecePath } from '../lib/shape.js';
import type { Bloc, Taille } from './pose.js';

/** Quatre bords de trois sortes : il n'y a que 81 contours par taille de case. */
const contours = new Map<string, string>();

/** Le contour d'une pièce, en pixels du cadre, prêt pour `clip-path`. */
export function contour(edges: Parameters<typeof piecePath>[0], cell: Taille): string {
  const cle = `${String(edges.top)},${String(edges.right)},${String(edges.bottom)},${String(edges.left)}/${cell.w.toFixed(2)}×${cell.h.toFixed(2)}`;
  const connu = contours.get(cle);
  if (connu !== undefined) return connu;
  if (contours.size > 400) contours.clear();
  let axe = 0;
  const trace = piecePath(edges).replace(/-?\d*\.?\d+/g, (valeur) => {
    const n = Number(valeur) * (axe % 2 === 0 ? cell.w : cell.h);
    axe += 1;
    return n.toFixed(2);
  });
  const chemin = `path('${trace}')`;
  contours.set(cle, chemin);
  return chemin;
}

export const Morceau = memo(
  function Morceau({
    bloc,
    cell,
    grid,
    bords = false,
    classe = '',
  }: {
    bloc: Bloc;
    cell: Taille;
    grid: Grid;
    bords?: boolean;
    classe?: string;
  }): JSX.Element {
    return (
      <>
        {bloc.pieces.map((piece) => (
          <div
            key={piece.id}
            className={`morceau piece--edge${
              bords && isBorder(grid, piece.col, piece.row) ? ' piece--border-hint' : ''
            } ${classe}`}
            style={{
              left: (piece.col - bloc.col - OVER) * cell.w,
              top: (piece.row - bloc.row - OVER) * cell.h,
              width: cell.w * BOX,
              height: cell.h * BOX,
              ['--clip' as string]: contour(piece.edges, cell),
              ['--fx' as string]: `${String((OVER - piece.col) * cell.w)}px`,
              ['--fy' as string]: `${String((OVER - piece.row) * cell.h)}px`,
            }}
          >
            <div className="piece-face" />
          </div>
        ))}
      </>
    );
  },
  (avant, apres) =>
    avant.bords === apres.bords &&
    avant.classe === apres.classe &&
    avant.cell.w === apres.cell.w &&
    avant.cell.h === apres.cell.h &&
    avant.bloc.pieces.length === apres.bloc.pieces.length &&
    avant.bloc.pieces.every((piece, i) => piece.id === apres.bloc.pieces[i]?.id),
);
