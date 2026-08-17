/**
 * La signature de l'auteur.
 *
 * On retourne toujours la boîte d'un puzzle pour voir qui l'a faite. La mention
 * se range donc au même endroit que le retour à l'arcade : deux repères hors du
 * jeu, dans le même murmure, réunis en haut de l'accueil. Elle ne suit pas le
 * joueur jusqu'à la table — devant cinq cents pièces, rien ne doit distraire.
 *
 * Le domaine nu ne répond pas : seul `www` est servi. Retirer ces quatre
 * lettres transformerait la signature en lien mort.
 */

import { type JSX } from 'react';

const AUTHOR_URL = 'https://www.tombp.fr';

export function Signature({ className = '' }: { className?: string }): JSX.Element {
  return (
    <p className={`signature ${className}`}>
      fait par{' '}
      {/* Nouvel onglet : une table peut être ouverte derrière, et la quitter
          couperait la partie de tout le monde plutôt que celle d'un seul. */}
      <a className="signature__link" href={AUTHOR_URL} target="_blank" rel="noreferrer">
        Tomi-Tom
      </a>
    </p>
  );
}
