/**
 * Le bac de révélateur, avec le tirage du joueur dedans.
 *
 * C'est la vedette de l'accueil et du salon, au même endroit sur les deux :
 * la photo choisie sort du blanc, comme une feuille qu'on agite sous la
 * lampe rouge. Quand il n'y a pas encore de photo, le bac montre une feuille
 * vierge, et c'est tout le bac qui sert à en choisir une.
 *
 * La révélation se rejoue à chaque nouvelle photo, jamais au simple rendu : la
 * clé de l'image suffit à remonter le nœud, et l'animation CSS repart.
 */

import type { JSX, ReactNode } from 'react';

export function Bac({
  image,
  legende,
  alt = 'Votre photo, dans le bac',
  className = '',
  children,
}: {
  /** Le texte de remplacement de la photo. */
  alt?: string;
  /** Une classe de plus sur la photo. */
  className?: string;
  /** La photo à révéler, ou `null` pour une feuille vierge. */
  image: string | null;
  /** Le ruban de masquage collé sur le bord du bac. */
  legende: string;
  /** Ce qui se pose sur la feuille vierge : l'invitation à choisir. */
  children?: ReactNode;
}): JSX.Element {
  return (
    <div className="bac">
      <div className="bac-cuve">
        <div className={`tirage${image === null ? ' tirage--vierge' : ''}`}>
          {image === null ? (
            children
          ) : (
            <img key={image} className={`tirage-img ${className}`.trim()} src={image} alt={alt} />
          )}
        </div>
        <div className="bac-liquide" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
      <span className="bac-scotch" aria-hidden="true">
        {legende}
      </span>
      <svg className="bac-pinces" viewBox="0 0 300 60" aria-hidden="true">
        <rect x="0" y="18" width="250" height="14" rx="6" fill="#c9a46a" />
        <rect x="0" y="34" width="250" height="10" rx="5" fill="#a9844c" />
        <rect x="236" y="14" width="56" height="34" rx="10" fill="#d8d3cc" />
      </svg>
    </div>
  );
}
