import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Sous jsdom, `URL` est celle du navigateur factice et `fileURLToPath` la
// refuse : on lui passe la chaîne `href`, qu'il reparse lui-même.
const ici = (relatif: string): string => fileURLToPath(new URL(relatif, import.meta.url).href);

describe('les polices ne chargent que le latin', () => {
  it('index.html pointe vers Google Fonts, pas vers un paquet qui embarque tous les scripts', () => {
    const html = readFileSync(ici('../index.html'), 'utf8');
    expect(html).toMatch(/fonts\.googleapis\.com\/css2/);
  });

  it('le CSS n’importe plus les paquets fontsource', () => {
    const css = readFileSync(ici('./styles.css'), 'utf8');
    expect(css).not.toMatch(/@fontsource/);
  });
});
