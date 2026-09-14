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

  /**
   * Le piège dans lequel un jeu voisin est tombé, et qu'on ferme ici.
   *
   * Déclarer les polices par `@import` dans la feuille de style paraît plus
   * propre que trois balises dans `index.html` — mais un `@import` placé après
   * `@import 'tailwindcss'` est **supprimé au build** (« @import must precede
   * all other statements »), sans que rien n'échoue. Le jeu part alors en
   * ligne dans sa police de repli, et personne ne le voit avant de comparer
   * deux captures.
   */
  it('les polices restent déclarées dans le document, pas importées par le CSS', () => {
    const css = readFileSync(ici('./styles.css'), 'utf8');
    expect(css).not.toMatch(/@import[^;]*fonts\.googleapis\.com/);

    const html = readFileSync(ici('../index.html'), 'utf8');
    expect(html).toMatch(/<link[^>]+rel="preconnect"[^>]+fonts\.gstatic\.com/);
    expect(html).toMatch(/<link[^>]+href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*rel="stylesheet"/s);
  });
});
