/**
 * L'image du puzzle : la recevoir, la réduire, la partager.
 *
 * C'est la partie la plus risquée du jeu, parce qu'elle touche à trois choses à
 * la fois : un fichier qui vient de l'utilisateur, un canal réseau qui n'aime
 * pas les gros messages, et la vie privée de celui qui envoie sa photo à
 * d'autres.
 *
 * Les décisions, dans l'ordre où elles comptent.
 *
 * **On redessine l'image, on ne la transmet jamais telle quelle.** Passer par un
 * canevas fait trois choses d'un coup : cela réduit la taille, cela applique
 * l'orientation EXIF pour que les photos de téléphone ne partent pas couchées,
 * et cela **supprime toutes les métadonnées** — dont la position GPS, qu'un
 * appareil enregistre par défaut et que personne n'a l'intention de partager
 * avec les trois autres joueurs.
 *
 * **Mille six cents pixels de grand côté.** Au-delà, on ne voit plus la
 * différence sur une pièce de puzzle, et le poids double. En dessous de mille,
 * les pièces d'un puzzle de cinq cents deviennent floues.
 *
 * **WebP quand le navigateur sait le faire.** À qualité égale, il pèse un tiers
 * de moins que le JPEG ; le repli JPEG existe pour les rares navigateurs qui ne
 * l'encodent pas.
 */

import { MAX_IMAGE_BYTES } from '@puzzlotom/engine';

/** Grand côté visé après réduction. */
export const TARGET_LONG_SIDE = 1600;

/** Qualité de compression. En dessous de 0,75, les aplats se marbrent. */
const QUALITY = 0.82;

/** Ce qu'un fichier a le droit de peser avant d'être ouvert. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/** En deçà, il n'y a plus assez de pixels pour distinguer les pièces. */
export const MIN_LONG_SIDE = 800;

/** Au-delà, la grille dégénère : un panorama ne se découpe pas en carrés. */
export const MAX_ASPECT = 3;

/**
 * Les types acceptés.
 *
 * Le SVG est absent volontairement : c'est un document, pas une image. Il peut
 * contenir des scripts et charger des ressources distantes, et il n'a rien à
 * faire dans un puzzle qu'on affiche chez trois inconnus.
 */
const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export interface PreparedImage {
  /** L'image réencodée, prête à partir sur le réseau. */
  data: string;
  /** Largeur divisée par hauteur, pour la découpe. */
  ratio: number;
  width: number;
  height: number;
  bytes: number;
  name: string;
}

export class ImageError extends Error {}

/**
 * Vérifie le fichier avant de l'ouvrir.
 *
 * On ne fait pas confiance à `file.type` : il vient du système de fichiers et
 * se falsifie en renommant. C'est un premier filtre poli, pas une sécurité —
 * la vraie vérification est que le décodage réussisse.
 */
function check(file: File): void {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageError('Ce fichier dépasse 25 Mo. Choisissez une image plus légère.');
  }
  if (file.type !== '' && !ACCEPTED.has(file.type)) {
    throw new ImageError('Ce format n’est pas accepté. JPEG, PNG, WebP ou AVIF.');
  }
}

/**
 * Décode le fichier en respectant son orientation.
 *
 * `createImageBitmap` avec `imageOrientation: 'from-image'` applique la
 * rotation EXIF, ce que l'ancien chemin par `<img>` ne fait pas partout. Le
 * repli couvre les navigateurs qui ne connaissent pas l'option.
 */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.decoding = 'async';
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new ImageError('Cette image n’a pas pu être lue.'));
        image.src = url;
      });
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function encode(canvas: HTMLCanvasElement, type: string): string {
  return canvas.toDataURL(type, QUALITY);
}

/**
 * Prépare une image pour le jeu.
 *
 * Rend l'image réduite, son format, et son poids réel. Jette avec un message
 * lisible si le fichier n'est pas une image, s'il est trop lourd, ou si même
 * après réduction il dépasse ce que le canal accepte.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  check(file);

  const source = await decode(file);
  const width = 'width' in source ? source.width : 0;
  const height = 'height' in source ? source.height : 0;
  if (width < 2 || height < 2) throw new ImageError('Cette image est vide ou illisible.');

  /*
   * Deux refus qui valent mieux qu'un puzzle raté.
   *
   * Une image de deux cents pixels découpée en cinq cents donne sept pixels par
   * pièce : ce n'est plus un puzzle, c'est une mosaïque de bouillie. Et un
   * panorama au-delà de trois pour un ne se découpe pas en cellules carrées —
   * la grille dégénère en une bande d'une seule ligne.
   */
  if (Math.max(width, height) < MIN_LONG_SIDE) {
    throw new ImageError(
      `Cette image est trop petite (${String(width)} × ${String(height)}). Il en faut une d’au moins ${String(MIN_LONG_SIDE)} pixels.`,
    );
  }
  const shape = Math.max(width / height, height / width);
  if (shape > MAX_ASPECT) {
    throw new ImageError('Cette image est trop allongée : les pièces ne pourraient pas rester carrées.');
  }

  // Une image plus petite que la cible n'est jamais agrandie : agrandir ne
  // rajoute pas de détail, cela ne fait que peser plus lourd.
  const scale = Math.min(1, TARGET_LONG_SIDE / Math.max(width, height));
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (context === null) throw new ImageError('Le navigateur n’a pas pu préparer l’image.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source as CanvasImageSource, 0, 0, w, h);
  if ('close' in source) source.close();

  let data = encode(canvas, 'image/webp');
  // Certains navigateurs rendent un PNG quand on leur demande un WebP : il
  // pèse trois fois plus, autant repasser en JPEG dans ce cas.
  if (!data.startsWith('data:image/webp')) data = encode(canvas, 'image/jpeg');

  if (data.length > MAX_IMAGE_BYTES) {
    // Un dernier essai plus compressé avant d'abandonner : c'est presque
    // toujours suffisant, et cela évite de renvoyer le joueur à son logiciel
    // de retouche.
    data = canvas.toDataURL('image/jpeg', 0.7);
  }
  if (data.length > MAX_IMAGE_BYTES) {
    throw new ImageError('Cette image reste trop lourde même compressée.');
  }

  return {
    data,
    ratio: w / h,
    width: w,
    height: h,
    bytes: data.length,
    name: file.name.slice(0, 40),
  };
}

/** Le poids, dit comme on le dit à quelqu'un. */
export function humanBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} o`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Charge une image encodée pour pouvoir la dessiner.
 *
 * Le client en a besoin pour découper les pièces : chacune n'est qu'une fenêtre
 * sur cette même image, décalée par sa position dans la grille.
 */
export function loadImage(data: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ImageError('Image illisible.'));
    image.src = data;
  });
}
