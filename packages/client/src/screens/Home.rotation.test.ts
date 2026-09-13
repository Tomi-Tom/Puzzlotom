import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Ce test lit la source sur disque. Sous jsdom, `URL` est celle du navigateur
// factice et `fileURLToPath` la refuse : on lui passe la chaîne `href`, qu'il
// reparse lui-même. (L'environnement `node` n'est plus possible : la mise en
// scène commune de `@tombp/arcade/test` suppose `window`.)
const ici = (relatif: string): string => fileURLToPath(new URL(relatif, import.meta.url).href);

describe('l’option « Pièces tournées »', () => {
  it('n’est plus proposée sur l’accueil : le client ne sait ni la dessiner ni l’émettre (P0)', () => {
    const source = readFileSync(ici('./Home.tsx'), 'utf8');
    expect(source).not.toContain('Pièces tournées');
    expect(source).not.toContain('options.rotation');
  });
});
