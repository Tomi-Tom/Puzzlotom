/**
 * Le moteur audio : zéro fichier, tout synthétisé.
 *
 * Un jeu de la collection ne charge ni MP3 ni WAV. Les quelques sons dont il a
 * besoin — un toc de carton, un souffle de découpe — se fabriquent en une
 * poignée d'oscillateurs, pour quelques centaines d'octets de code contre
 * plusieurs dizaines de kilo-octets d'asset, et sans la latence du premier
 * chargement.
 *
 * Le contexte et le bus viennent de `@tombp/arcade`, et c'est délibéré : un
 * onglet n'a droit qu'à un petit nombre d'`AudioContext`, et le volume réglé
 * par `<BoutonSon />` doit valoir pour les sons du jeu comme pour ceux du
 * cadre commun. On ne fabrique donc rien ici, on se branche.
 */

import { bus, contexte, deverrouiller } from '@tombp/arcade';

export { bus };

/**
 * Réveille le contexte audio.
 *
 * À appeler dans le gestionnaire d'un vrai geste, **sans `await` avant** : sur
 * iOS Safari, une continuation asynchrone perd le jeton du geste et le
 * déblocage échoue en silence. `<BoutonSon />` pose déjà l'amorce au premier
 * contact ; celle-ci est le filet.
 */
export function reveiller(): AudioContext | null {
  return deverrouiller() ?? contexte();
}

/**
 * Une seconde de bruit blanc, fabriquée une fois et réutilisée.
 *
 * C'est la matière de tout ce qui frotte : la découpe, le mat du carton. La
 * régénérer à chaque son allouerait 44 100 flottants par toc.
 */
let reserve: AudioBuffer | null = null;

export function bruitBlanc(ctx: AudioContext): AudioBuffer {
  if (reserve !== null && reserve.sampleRate === ctx.sampleRate) return reserve;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const canal = buffer.getChannelData(0);
  for (let i = 0; i < canal.length; i += 1) canal[i] = Math.random() * 2 - 1;
  reserve = buffer;
  return buffer;
}
