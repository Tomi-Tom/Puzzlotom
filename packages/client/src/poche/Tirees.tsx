/**
 * Ce qui est déjà posé, peint sur une seule toile.
 *
 * Une pièce posée ne bouge plus : elle n'a pas besoin d'un nœud à elle. Cinq
 * cents pièces finies coûtent ici une image, et zoomer ou déplacer le cadre
 * reste fluide jusqu'à la dernière. Chaque pièce n'est peinte qu'une fois, au
 * moment où elle se pose, avec son trait de coupe.
 */

import { useLayoutEffect, useRef, type JSX } from 'react';

import type { GameView } from '@puzzlotom/engine';

import { BOX, OVER, piecePath } from '../lib/shape.js';
import type { Taille } from './pose.js';

export function Tirees({
  game,
  image,
  cadre,
}: {
  game: GameView;
  image: HTMLImageElement;
  cadre: Taille;
}): JSX.Element {
  const toile = useRef<HTMLCanvasElement>(null);
  const peintes = useRef(new Set<number>());
  // Deux pixels et demi par unité au plus : la photo n'en a pas davantage.
  const k = Math.min(2.6, 1600 / Math.max(cadre.w, cadre.h));
  const largeur = Math.round(cadre.w * k);
  const hauteur = Math.round(cadre.h * k);
  const partie = `${String(game.startedAt)}/${String(game.total)}/${String(largeur)}×${String(hauteur)}/${String(image.src.length)}`;
  const derniere = useRef('');

  useLayoutEffect(() => {
    const ctx = toile.current?.getContext('2d') ?? null;
    if (ctx === null) return;
    if (derniere.current !== partie) {
      derniere.current = partie;
      peintes.current.clear();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, largeur, hauteur);
    }
    const cw = largeur / game.grid.cols;
    const ch = hauteur / game.grid.rows;
    const iw = image.naturalWidth / largeur;
    const ih = image.naturalHeight / hauteur;
    for (const piece of game.pieces) {
      if (!piece.placed || peintes.current.has(piece.id)) continue;
      peintes.current.add(piece.id);
      const trait = new Path2D(piecePath(piece.edges));
      const x0 = (piece.col - OVER) * cw;
      const y0 = (piece.row - OVER) * ch;
      ctx.save();
      ctx.setTransform(cw, 0, 0, ch, x0, y0);
      ctx.clip(trait);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const x = Math.max(0, x0);
      const y = Math.max(0, y0);
      const w = Math.min(largeur, x0 + BOX * cw) - x;
      const h = Math.min(hauteur, y0 + BOX * ch) - y;
      ctx.drawImage(image, x * iw, y * ih, w * iw, h * ih, x, y, w, h);
      // Le trait de coupe : un filet sombre, qui dit encore le puzzle.
      ctx.setTransform(cw, 0, 0, ch, x0, y0);
      ctx.lineWidth = 2.4 / cw;
      ctx.strokeStyle = 'rgb(30 14 8 / 0.34)';
      ctx.stroke(trait);
      ctx.restore();
    }
  });

  return (
    <canvas
      ref={toile}
      className="posees"
      width={largeur}
      height={hauteur}
      style={{ width: cadre.w, height: cadre.h }}
      aria-hidden="true"
    />
  );
}
