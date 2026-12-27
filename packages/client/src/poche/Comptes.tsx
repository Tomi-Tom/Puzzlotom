/**
 * Le nombre de pièces, au téléphone : la minuterie dépliée en réglette.
 *
 * Le cadran rond du PC, réduit à la taille d'un téléphone, donnait sept cibles
 * de vingt-sept pixels de haut. Une réglette sur toute la largeur offre à
 * chacune la place d'un pouce, et l'aiguille rouge glisse de l'une à l'autre.
 */

import type { JSX } from 'react';

import { PIECE_COUNTS, type PieceCount } from '@puzzlotom/engine';

import { vibrer } from './ecran.js';

export function Comptes({
  valeur,
  onChange,
  disabled = false,
}: {
  valeur: PieceCount;
  onChange: (count: PieceCount) => void;
  disabled?: boolean;
}): JSX.Element {
  const index = Math.max(0, PIECE_COUNTS.indexOf(valeur));
  return (
    <div
      className="comptes"
      role="group"
      aria-label="Nombre de pièces"
      style={{ ['--n' as string]: PIECE_COUNTS.length, ['--i' as string]: index }}
    >
      <span className="comptes-aiguille" aria-hidden="true" />
      {PIECE_COUNTS.map((count) => (
        <button
          key={count}
          type="button"
          aria-pressed={count === valeur}
          disabled={disabled}
          onClick={() => {
            if (count === valeur) return;
            vibrer(7);
            onChange(count);
          }}
        >
          {count}
        </button>
      ))}
    </div>
  );
}
