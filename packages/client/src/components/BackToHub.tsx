/** Le retour à l'arcade, présent dans tous les jeux de la collection. */

import { type JSX } from 'react';

export function BackToHub({ className = '' }: { className?: string }): JSX.Element {
  return (
    <a
      href="https://arcade.tombp.fr"
      className={`btn btn--ghost btn--small ${className}`}
      aria-label="Retour à l’arcade"
    >
      <span aria-hidden="true">←</span>
      {/*
        Sur un téléphone, la barre de la table n'a pas la place de dire le mot :
        la flèche suffit, et le nom du lien reste porté par `aria-label`. Un
        libellé qu'on abrège ne se supprime pas, il change de support.
      */}
      <span className="au-large" aria-hidden="true">
        Arcade
      </span>
    </a>
  );
}
