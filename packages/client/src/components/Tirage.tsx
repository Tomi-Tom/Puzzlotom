/**
 * Le final : le tirage fixé, en plein écran.
 *
 * Un éclair blanc — l'agrandisseur qui expose —, puis la pellicule entre d'un
 * coup par la droite, la photo du joueur en négatif au milieu, et passe en
 * positif sous nos yeux. C'est la même photo qu'au départ, qu'on a révélée
 * dans le bac de l'accueil : la boucle du labo se ferme.
 *
 * Trois règles tiennent ce composant.
 *
 * **Rien de lourd au moment du final.** Le négatif est calculé longtemps
 * avant, pendant un temps mort (`requestIdleCallback`), dès que la photo est
 * là ; les deux images sont dans le DOM et décodées depuis le début de la
 * partie. Au dernier clic, il ne reste qu'à allumer des animations
 * d'opacité et de translation, que le compositeur joue seul. (La maquette
 * du Chalet avait appris à ses dépens qu'un givre peint à la volée retardait
 * son final de vingt secondes.)
 *
 * **Le calque ne capte aucun clic** (`pointer-events: none`) : la table reste
 * derrière, et l'écran de fin, posé par-dessus, garde ses boutons.
 *
 * **En mouvement réduit, l'état final d'emblée** : la pellicule est en place,
 * la photo en positif, sans éclair. Toutes les animations partent de leur
 * état initial (`animation-fill-mode: both`) : les couper suffit à montrer la
 * fin.
 */

import { useEffect, useState, type JSX } from 'react';

/**
 * Le négatif couleur d'une photo : les valeurs inversées, sous le masque
 * orangé d'un film C-41. Calculé une fois, en dehors du final.
 */
export function useNegatif(source: string | null): string | null {
  const [negatif, setNegatif] = useState<string | null>(null);

  useEffect(() => {
    if (source === null) return;
    let vivant = true;
    let url: string | null = null;
    const attendre =
      typeof requestIdleCallback === 'function'
        ? (fn: () => void) => requestIdleCallback(fn, { timeout: 4000 })
        : (fn: () => void) => window.setTimeout(fn, 600);

    attendre(() => {
      const image = new Image();
      image.onload = () => {
        if (!vivant) return;
        // Une pellicule n'a pas besoin de la pleine définition : 900 px de
        // large suffisent à l'écran, et le calcul reste sous les 20 ms.
        const k = Math.min(1, 900 / image.naturalWidth);
        const w = Math.max(1, Math.round(image.naturalWidth * k));
        const h = Math.max(1, Math.round(image.naturalHeight * k));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx === null) return;
        ctx.drawImage(image, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h);
        const d = pixels.data;
        for (let i = 0; i < d.length; i += 4) {
          // Inversion, puis le masque orangé du support (R 1, V 0,72, B 0,5).
          d[i] = 255 - (d[i] ?? 0);
          d[i + 1] = ((255 - (d[i + 1] ?? 0)) * 0.72) | 0;
          d[i + 2] = ((255 - (d[i + 2] ?? 0)) * 0.5) | 0;
        }
        ctx.putImageData(pixels, 0, 0);
        canvas.toBlob(
          (blob) => {
            if (!vivant || blob === null) return;
            url = URL.createObjectURL(blob);
            setNegatif(url);
          },
          'image/jpeg',
          0.88,
        );
      };
      image.src = source;
    });

    return () => {
      vivant = false;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [source]);

  return negatif;
}

export function Tirage({
  image,
  negatif,
  etat,
  pieces,
}: {
  image: string;
  negatif: string | null;
  /** `attente` : prêt et caché ; `joue` : la séquence ; `fini` : l'état final d'emblée. */
  etat: 'attente' | 'joue' | 'fini';
  pieces: number;
}): JSX.Element {
  const bord = `PUZZLOTOM 400      ▸${String(pieces)}      ▸${String(pieces)}A      `.repeat(6);
  // Sans négatif prêt (navigateur très lent), la pellicule montre la photo
  // grisée : on ne bloque jamais le final pour l'attendre.
  const neg = negatif ?? image;

  return (
    <div className="tf" data-etat={etat} data-negatif={negatif === null ? 'non' : 'oui'} aria-hidden="true">
      <div className="tf-noir" />
      <div className="tf-secousse">
        <div className="tf-film">
          <div className="tf-trous tf-trous--haut" />
          <div className="tf-trous tf-trous--bas" />
          <div className="tf-bord tf-bord--haut">{bord}</div>
          <div className="tf-bord tf-bord--bas">{bord.slice(9) + bord.slice(0, 9)}</div>
          <div className="tf-vue tf-vue--avant">
            <img src={neg} alt="" decoding="async" />
          </div>
          <div className="tf-vue tf-vue--centre">
            <img className="tf-negatif" src={neg} alt="" decoding="async" />
            <img className="tf-positif" src={image} alt="" decoding="async" />
          </div>
          <div className="tf-vue tf-vue--apres">
            <img src={neg} alt="" decoding="async" />
          </div>
        </div>
      </div>
      <div className="tf-eclair" />
    </div>
  );
}
