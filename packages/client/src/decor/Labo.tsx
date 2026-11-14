/**
 * La Chambre noire : le labo photo du sous-sol, à 22 h.
 *
 * Un seul décor pour les trois écrans, monté une fois par `App` et jamais
 * démonté : la lampe inactinique, le plan de travail mouillé et le fil où
 * sèchent les bandes d'essai restent **au même endroit** de l'accueil jusqu'au
 * jeu. On ne change pas de pièce en ouvrant la table, on tire la chaise.
 *
 * Tout est en CSS, peint une fois : aucun élément ne bouge ici, sinon le
 * bourdonnement de l'enseigne et les ondes du bac au palier « Splendide »
 * (`styles.css`). Le rouge reste au bord : sur la table lumineuse, la photo
 * du joueur garde ses vraies couleurs.
 */

import type { JSX } from 'react';

export type Ecran = 'accueil' | 'salon' | 'table';

export function Labo({ ecran }: { ecran: Ecran }): JSX.Element {
  return (
    <div className="labo" data-ecran={ecran} aria-hidden="true">
      <div className="labo-plan" />
      <div className="labo-grain" />
      <div className="labo-halo" />
      <div className="labo-ampoule">
        <i />
      </div>
      {/* Le fil à sécher : les bandes d'essai d'avant le tirage, dégradées
          de deux en deux secondes. Elles ne montrent aucune image : la seule
          photo du labo est celle du joueur. */}
      <div className="labo-sechoir">
        {[0, 1, 2].map((index) => (
          <span key={index} className="bande-essai" style={{ ['--i' as string]: index }}>
            {['2 s', '4 s', '8 s', '16 s', '32 s'].map((pose) => (
              <b key={pose}>{pose}</b>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

/** L'enseigne lumineuse au-dessus de la porte : le titre du jeu. */
export function Enseigne({ sousTitre }: { sousTitre: string }): JSX.Element {
  return (
    <div className="enseigne">
      <div className="enseigne-verre">
        <h1 className="enseigne-titre">Puzzlotom</h1>
        <p className="enseigne-sous">{sousTitre}</p>
      </div>
    </div>
  );
}
