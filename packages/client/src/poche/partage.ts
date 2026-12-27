/** Inviter depuis un téléphone : la vraie feuille de partage, sinon la copie. */

import { invitationLink } from '../lib/router.js';
import { useStore } from '../lib/store.js';

export async function inviter(code: string): Promise<void> {
  const lien = invitationLink(code, window.location.origin);
  const avis = useStore.getState().pushNotice;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Puzzlotom',
        text: `Un puzzle à faire ensemble. Table ${code} :`,
        url: lien,
      });
      return;
    } catch (erreur) {
      // Refermer la feuille de partage n'est pas une panne.
      if (erreur instanceof DOMException && erreur.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(lien);
    avis('Lien copié.');
  } catch {
    avis(`Lien : ${lien}`);
  }
}
