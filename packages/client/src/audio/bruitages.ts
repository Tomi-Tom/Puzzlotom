/**
 * Les bruitages de Puzzlotom.
 *
 * Cinq, pas davantage : un puzzle se joue une heure, et un son qu'on entend
 * cinq cents fois doit être court, mat, et n'avoir aucune couleur. Tout ce qui
 * chante ici finirait par fatiguer.
 *
 * Le son de fin de partie n'est **pas** dans cette liste : il appartient au
 * cadre commun, `<EcranFin>` le joue lui-même à partir du verdict. En ajouter
 * un ici ferait deux fanfares au même instant.
 *
 * Aucune de ces fonctions ne jette quand il n'y a pas de contexte audio — ni
 * sous jsdom, ni avant le premier geste de l'utilisateur, ni quand le son est
 * coupé. Un bruitage est un ornement : il se tait, il n'interrompt rien.
 */

import { bruitBlanc, bus, reveiller } from './moteur.js';

interface Note {
  hz: number;
  quand: number;
  duree: number;
  volume: number;
  forme?: OscillatorType;
}

/**
 * Le filet.
 *
 * Un bruitage n'a pas le droit d'interrompre une partie. Les raisons de jeter
 * sont réelles et variées — un contexte suspendu, un nombre de nœuds épuisé
 * après une heure de jeu, une doublure de test qui n'implémente que la moitié
 * de l'API — et aucune ne vaut qu'on perde la pièce qu'on tenait.
 */
function sansBruit(jouer: () => void): void {
  try {
    jouer();
  } catch {
    // Rien : le silence est la dégradation correcte d'un ornement sonore.
  }
}

function jouerNotes(notes: readonly Note[]): void {
  sansBruit(() => {
    poserNotes(notes);
  });
}

function poserNotes(notes: readonly Note[]): void {
  const ctx = reveiller();
  const sortie = bus();
  if (!ctx || !sortie) return;
  const t0 = ctx.currentTime;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.forme ?? 'triangle';
    osc.frequency.setValueAtTime(note.hz, t0 + note.quand);
    gain.gain.setValueAtTime(0, t0 + note.quand);
    gain.gain.linearRampToValueAtTime(note.volume, t0 + note.quand + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.quand + note.duree);
    osc.connect(gain);
    gain.connect(sortie);
    osc.start(t0 + note.quand);
    osc.stop(t0 + note.quand + note.duree + 0.02);
  }
}

function jouerSouffle(quand: number, duree: number, volume: number, de: number, vers: number): void {
  sansBruit(() => {
    poserSouffle(quand, duree, volume, de, vers);
  });
}

function poserSouffle(quand: number, duree: number, volume: number, de: number, vers: number): void {
  const ctx = reveiller();
  const sortie = bus();
  if (!ctx || !sortie) return;
  const t0 = ctx.currentTime + quand;
  const source = ctx.createBufferSource();
  source.buffer = bruitBlanc(ctx);
  const filtre = ctx.createBiquadFilter();
  filtre.type = 'lowpass';
  filtre.frequency.setValueAtTime(de, t0);
  filtre.frequency.exponentialRampToValueAtTime(Math.max(40, vers), t0 + duree);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duree);
  source.connect(filtre);
  filtre.connect(gain);
  gain.connect(sortie);
  source.start(t0);
  source.stop(t0 + duree + 0.05);
}

/** Geste 2 — le toc sourd du carton qui se scelle. Le son du jeu, celui qu'on entend le plus. */
export function toc(): void {
  jouerNotes([{ hz: 180, quand: 0, duree: 0.09, volume: 0.12, forme: 'sine' }]);
  jouerSouffle(0, 0.07, 0.06, 900, 200);
}

/** Au téléphone — la pièce se décolle de la réserve : un frottement, à peine. */
export function prise(): void {
  jouerSouffle(0, 0.05, 0.045, 1600, 700);
}

/** Geste 1 — la découpe, un souffle qui s'ouvre en montant. Une fois par partie. */
export function decoupe(): void {
  jouerSouffle(0, 0.5, 0.08, 300, 2200);
}

/** Geste 6 — un autre joueur vient de poser une pièce. Plus discret que le sien. */
export function entree(): void {
  jouerNotes([{ hz: 440, quand: 0, duree: 0.08, volume: 0.06, forme: 'sine' }]);
}

/** Quelqu'un quitte la table. */
export function sortie(): void {
  jouerNotes([{ hz: 220, quand: 0, duree: 0.12, volume: 0.06, forme: 'sine' }]);
}
