/**
 * « Poche » : le téléphone, tenu d'une main ou couché entre deux pouces.
 *
 * Une seule question, posée à un seul endroit. Les écrans la lisent avec
 * `usePoche()` et montent une composition différente ; la feuille de style la
 * lit sur la racine (`data-poche`), pour les rares éléments partagés avec le
 * PC (avis, coupure réseau, pellicule de fin).
 *
 * Le doigt compte autant que la taille : une fenêtre étroite sur un ordinateur
 * garde la page du PC, une tablette aussi.
 */

import { useSyncExternalStore } from 'react';

export const REQUETE_POCHE =
  '(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)';
const REQUETE_COUCHE = '(orientation: landscape)';

export type Poche = 'non' | 'debout' | 'couche';

export function lirePoche(): Poche {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'non';
  if (!window.matchMedia(REQUETE_POCHE).matches) return 'non';
  return window.matchMedia(REQUETE_COUCHE).matches ? 'couche' : 'debout';
}

function abonner(prevenir: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const listes = [window.matchMedia(REQUETE_POCHE), window.matchMedia(REQUETE_COUCHE)];
  for (const liste of listes) liste.addEventListener?.('change', prevenir);
  return () => {
    for (const liste of listes) liste.removeEventListener?.('change', prevenir);
  };
}

export function usePoche(): Poche {
  return useSyncExternalStore(abonner, lirePoche, () => 'non');
}

/** Pose `data-poche` sur la racine et le tient à jour (écran tourné). */
export function installerPoche(): void {
  const ecrire = (): void => {
    const poche = lirePoche();
    if (poche === 'non') delete document.documentElement.dataset.poche;
    else document.documentElement.dataset.poche = poche;
  };
  ecrire();
  abonner(ecrire);
}

/** Le retour dans la paume. iOS l'ignore : jamais seul porteur d'information. */
export function vibrer(motif: number | number[]): void {
  try {
    navigator.vibrate?.(motif);
  } catch {
    // Un ornement ne jette pas.
  }
}
