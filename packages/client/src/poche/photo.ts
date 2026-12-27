/** Ce que le téléphone tire de la photo : une adresse courte, et ses teintes. */

import { useEffect, useState } from 'react';

import type { Grid } from '@puzzlotom/engine';

import { rangDeTeinte } from './pose.js';

/**
 * Une adresse courte pour la photo.
 *
 * Elle arrive encodée dans une chaîne de plusieurs centaines de kilooctets ;
 * la recopier dans le style de chaque pièce coûte cher au navigateur.
 */
export function useAdresse(image: HTMLImageElement | null): string {
  const source = image?.src ?? '';
  const [adresse, setAdresse] = useState('');
  useEffect(() => {
    if (!source.startsWith('data:') || typeof URL.createObjectURL !== 'function') return;
    let vivant = true;
    let url = '';
    void fetch(source)
      .then((reponse) => reponse.blob())
      .then((blob) => {
        if (!vivant) return;
        url = URL.createObjectURL(blob);
        setAdresse(url);
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
      setAdresse('');
      if (url !== '') URL.revokeObjectURL(url);
    };
  }, [source]);
  return adresse === '' ? source : adresse;
}

/** La couleur moyenne de chaque pièce, en un rang : un pixel par pièce suffit. */
export function teintesDe(image: HTMLImageElement, grid: Grid): number[] | null {
  try {
    const toile = document.createElement('canvas');
    toile.width = grid.cols;
    toile.height = grid.rows;
    const ctx = toile.getContext('2d', { willReadFrequently: true });
    if (ctx === null) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, grid.cols, grid.rows);
    const d = ctx.getImageData(0, 0, grid.cols, grid.rows).data;
    const rangs: number[] = [];
    for (let i = 0; i < d.length; i += 4) rangs.push(rangDeTeinte(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0));
    return rangs;
  } catch {
    return null;
  }
}
