import { describe, expect, it } from 'vitest';

import * as bruitages from './bruitages.js';

describe('les bruitages ne jettent jamais, même sans AudioContext', () => {
  it('toc, prise, decoupe, entree, sortie s’exécutent sans navigateur audio', () => {
    // Un bruitage est un ornement : sous jsdom, avant le premier geste de
    // l'utilisateur, ou le son coupé, il se tait — il n'interrompt jamais le
    // jeu. C'est la seule chose qui compte vraiment ici, et c'est justement ce
    // qu'aucune oreille ne peut vérifier.
    expect(() => bruitages.toc()).not.toThrow();
    expect(() => bruitages.prise()).not.toThrow();
    expect(() => bruitages.decoupe()).not.toThrow();
    expect(() => bruitages.entree()).not.toThrow();
    expect(() => bruitages.sortie()).not.toThrow();
  });
});
