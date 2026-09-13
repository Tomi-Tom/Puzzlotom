// @vitest-environment node
// Ce test lit la source sur disque : sous jsdom, `import.meta.url` devient une
// adresse http et `fileURLToPath` refuse. Il n'a pas besoin du DOM.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

describe('l’option « Pièces tournées »', () => {
  it('n’est plus proposée sur l’accueil : le client ne sait ni la dessiner ni l’émettre (P0)', () => {
    const source = readFileSync(fileURLToPath(new URL('./Home.tsx', import.meta.url)), 'utf8');
    expect(source).not.toContain('Pièces tournées');
    expect(source).not.toContain('options.rotation');
  });
});
