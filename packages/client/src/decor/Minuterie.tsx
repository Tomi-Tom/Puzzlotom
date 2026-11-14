/**
 * La minuterie de labo, qui règle le nombre de pièces.
 *
 * Sur une vraie minuterie, l'aiguille dit le temps de pose ; ici elle dit la
 * taille du puzzle. Les sept comptes de `PIECE_COUNTS` sont des boutons posés
 * sur le cadran, en vert phosphore, et celui qui est choisi s'allume au rouge
 * de la lampe. Ce sont de vrais boutons, dans l'ordre du cadran : Tab les
 * parcourt, Entrée choisit, et les flèches font tourner l'aiguille d'un cran.
 */

import type { JSX, KeyboardEvent } from 'react';

import { PIECE_COUNTS, type PieceCount } from '@puzzlotom/engine';

/** L'arc du cadran : de −135° à +135°, un cran tous les 45°. */
const angleDe = (index: number): number =>
  -135 + (index * 270) / Math.max(1, PIECE_COUNTS.length - 1);

export function Minuterie({
  valeur,
  onChange,
  disabled = false,
}: {
  valeur: PieceCount;
  onChange: (count: PieceCount) => void;
  disabled?: boolean;
}): JSX.Element {
  const courant = Math.max(0, PIECE_COUNTS.indexOf(valeur));

  const auClavier = (event: KeyboardEvent): void => {
    const pas =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0;
    if (pas === 0 || disabled) return;
    event.preventDefault();
    const suivant = PIECE_COUNTS[Math.min(PIECE_COUNTS.length - 1, Math.max(0, courant + pas))];
    if (suivant !== undefined) onChange(suivant);
  };

  return (
    <div
      className="cadran"
      role="group"
      aria-label="Nombre de pièces"
      onKeyDown={auClavier}
      data-disabled={disabled || undefined}
    >
      <div className="cadran-face" />
      {PIECE_COUNTS.map((count, index) => {
        const angle = (angleDe(index) * Math.PI) / 180;
        return (
          <button
            key={count}
            type="button"
            className={`chip cadran-cran${count === valeur ? ' chip--on' : ''}`}
            aria-pressed={count === valeur}
            disabled={disabled}
            style={{
              left: `${String(50 + Math.sin(angle) * 35)}%`,
              top: `${String(50 - Math.cos(angle) * 35)}%`,
            }}
            onClick={() => onChange(count)}
          >
            {count}
          </button>
        );
      })}
      <div
        className="cadran-aiguille"
        style={{ transform: `rotate(${String(angleDe(courant))}deg)` }}
        aria-hidden="true"
      />
      <div className="cadran-moyeu" aria-hidden="true" />
    </div>
  );
}
