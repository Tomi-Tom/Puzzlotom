/**
 * Le dessin d'une pièce de puzzle.
 *
 * Une pièce est un carré dont chacun des quatre bords est soit droit — un bord
 * de cadre — soit orné d'une languette qui sort ou qui rentre. Tout le reste du
 * jeu en découle : c'est cette forme qui dit à l'œil quelle pièce va où.
 *
 * Le chemin est décrit dans un carré unité, avec un **débord** : la languette
 * sort de la cellule d'environ un cinquième de sa largeur. La boîte de dessin
 * est donc plus grande que la cellule, et c'est ce débord qui explique pourquoi
 * les pièces se chevauchent visuellement sans se chevaucher logiquement.
 *
 * La languette est faite de trois courbes cubiques : le col qui se rétrécit, la
 * tête ronde, le col qui revient. Les nombres viennent de l'observation d'un
 * vrai puzzle — un col plus étroit que la tête, sinon la pièce ne « tient » pas
 * à l'œil — et non d'un calcul : il n'y a pas de bonne formule, seulement des
 * proportions qui ont l'air justes.
 */

import type { Edges, Tab } from '@puzzlotom/engine';

/** Débord de la languette, en fraction de la cellule. */
export const OVER = 0.22;

/** Où commence et finit la languette le long du bord. */
const NECK_START = 0.36;
const NECK_END = 0.64;
/** Largeur du col, plus étroit que la tête : c'est ce qui fait la prise. */
const NECK = 0.09;
/** Hauteur de la tête, dans le sens du débord. */
const HEAD = 0.2;

/**
 * Un bord, tracé du point (0,0) au point (1,0) dans un repère local.
 *
 * Le repère est ensuite tourné par l'appelant pour les quatre côtés : décrire
 * un seul bord et le faire tourner évite quatre versions du même calcul, et
 * quatre occasions de se tromper.
 */
function edgePath(tab: Tab): string {
  if (tab === 0) return 'L 1 0';

  // Le signe décide du côté où la tête sort.
  const s = tab;
  const h = HEAD * s;
  const n = NECK;

  return [
    `L ${String(NECK_START)} 0`,
    // Le col qui se pince et monte vers la tête.
    `C ${String(NECK_START + n)} ${String(h * 0.1)} ${String(NECK_START - n * 0.4)} ${String(h * 0.55)} ${String(0.5 - n * 1.1)} ${String(h * 0.62)}`,
    // La tête, ronde et symétrique.
    `C ${String(0.5 - n * 2)} ${String(h * 1.35)} ${String(0.5 + n * 2)} ${String(h * 1.35)} ${String(0.5 + n * 1.1)} ${String(h * 0.62)}`,
    // Le col qui redescend vers le bord.
    `C ${String(NECK_END + n * 0.4)} ${String(h * 0.55)} ${String(NECK_END - n)} ${String(h * 0.1)} ${String(NECK_END)} 0`,
    'L 1 0',
  ].join(' ');
}

/**
 * Le chemin complet d'une pièce, dans une boîte de côté `1 + 2 × OVER`.
 *
 * Les quatre bords sont parcourus dans le sens horaire, chacun tracé dans son
 * repère local puis ramené dans celui de la pièce. Un bord qui n'a pas de
 * languette reste une ligne droite, et c'est ce qui donne au contour du puzzle
 * son allure de cadre.
 */
export function piecePath(edges: Edges): string {
  const o = OVER;
  // Les quatre coins de la cellule, dans la boîte élargie.
  const p = {
    tl: [o, o],
    tr: [o + 1, o],
    br: [o + 1, o + 1],
    bl: [o, o + 1],
  } as const;

  /**
   * Place un bord local dans le repère de la pièce.
   *
   * `dx`/`dy` est la direction du bord, `nx`/`ny` sa normale sortante — celle
   * du côté où la languette pousse quand le signe est positif.
   */
  const place = (
    from: readonly [number, number],
    dx: number,
    dy: number,
    nx: number,
    ny: number,
    tab: Tab,
  ): string => {
    const raw = edgePath(tab);
    if (tab === 0) return `L ${String(from[0] + dx)} ${String(from[1] + dy)}`;

    // Chaque coordonnée du chemin local (u le long du bord, v sur la normale)
    // devient un point du repère de la pièce.
    return raw.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_match, us: string, vs: string) => {
      const u = Number(us);
      const v = Number(vs);
      const x = from[0] + dx * u + nx * v;
      const y = from[1] + dy * u + ny * v;
      return `${x.toFixed(4)} ${y.toFixed(4)}`;
    });
  };

  return [
    `M ${String(p.tl[0])} ${String(p.tl[1])}`,
    // Haut : de gauche à droite, la languette sort vers le haut.
    place(p.tl, 1, 0, 0, -1, edges.top),
    // Droite : de haut en bas, la languette sort vers la droite.
    place(p.tr, 0, 1, 1, 0, edges.right),
    // Bas : de droite à gauche, la languette sort vers le bas.
    place(p.br, -1, 0, 0, 1, edges.bottom),
    // Gauche : de bas en haut, la languette sort vers la gauche.
    place(p.bl, 0, -1, -1, 0, edges.left),
    'Z',
  ].join(' ');
}

/**
 * La boîte de dessin d'une pièce, en fraction de la cellule.
 *
 * Toujours la même, avec ou sans languettes : une boîte qui changerait de
 * taille selon les bords obligerait à repositionner chaque pièce
 * individuellement, alors qu'ici toutes se placent de la même façon.
 */
export const BOX = 1 + 2 * OVER;
