/**
 * Le sélecteur de rendu : automatique, ou imposé par le joueur.
 *
 * Un seul bouton qui fait le tour des quatre réglages, plutôt qu'un menu : il
 * tient dans la colonne d'outils du PC comme dans la rangée du téléphone, et
 * se lit d'un mot. Le choix s'applique tout de suite et se retient d'une
 * visite à l'autre (`lib/qualite`).
 */

import type { JSX } from 'react';

import { NOMS, qualite, useQualite, type Choix } from '../lib/qualite/index.js';

const ORDRE: Choix[] = ['auto', 'haut', 'moyen', 'bas'];

export function ChoixRendu({ className = '' }: { className?: string }): JSX.Element {
  const { choix, palier } = useQualite();
  const libelle = choix === 'auto' ? `Auto · ${NOMS[palier]}` : NOMS[choix];
  const suivant = ORDRE[(ORDRE.indexOf(choix) + 1) % ORDRE.length] ?? 'auto';
  return (
    <button
      type="button"
      className={`choix-rendu ${className}`.trim()}
      onClick={() => qualite().choisir(suivant)}
      title="Rendu de la table : automatique, Splendide, Équilibré ou Économie"
    >
      <span className="choix-rendu-mot">Rendu</span> {libelle}
    </button>
  );
}
