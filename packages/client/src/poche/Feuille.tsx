/**
 * Une feuille qui monte du bas, et que le bouton « retour » du téléphone
 * referme.
 *
 * On pose une entrée dans l'historique à l'ouverture, sans changer d'adresse :
 * le retour la retire et ferme la feuille au lieu de quitter la table. Fermée
 * autrement, elle retire elle-même son entrée.
 */

import { useEffect, useRef, type JSX, type ReactNode } from 'react';

export function useRetour(ouvert: boolean, fermer: () => void): void {
  const derniere = useRef(fermer);
  derniere.current = fermer;
  useEffect(() => {
    if (!ouvert) return;
    const marque = `feuille-${String(Date.now())}`;
    const adresse = window.location.href;
    // Au tour suivant : React monte deux fois en développement, et un retour
    // demandé entre les deux refermerait la feuille qui vient de s'ouvrir.
    const minuteur = window.setTimeout(() => window.history.pushState({ marque }, ''), 0);
    const auRetour = (): void => derniere.current();
    window.addEventListener('popstate', auRetour);
    return () => {
      window.clearTimeout(minuteur);
      window.removeEventListener('popstate', auRetour);
      // Seulement si notre entrée est encore au sommet, et la page la même :
      // quitter la table a pu changer l'adresse entre-temps.
      const etat = window.history.state as { marque?: string } | null;
      if (etat?.marque === marque && window.location.href === adresse) window.history.back();
    };
  }, [ouvert]);
}

export function Feuille({
  titre,
  onFermer,
  children,
  classe = '',
}: {
  titre: string;
  onFermer: () => void;
  children: ReactNode;
  classe?: string;
}): JSX.Element {
  useRetour(true, onFermer);
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boite.current?.focus({ preventScroll: true });
    const clavier = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onFermer();
    };
    window.addEventListener('keydown', clavier);
    return () => window.removeEventListener('keydown', clavier);
  }, [onFermer]);

  return (
    <div className="feuille-fond" onClick={onFermer}>
      <div
        ref={boite}
        className={`feuille ${classe}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="feuille-tete">
          <h2>{titre}</h2>
          <button type="button" className="rond" onClick={onFermer} aria-label="Fermer">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 5 L19 19 M19 5 L5 19" />
            </svg>
          </button>
        </header>
        <div className="feuille-corps">{children}</div>
      </div>
    </div>
  );
}
