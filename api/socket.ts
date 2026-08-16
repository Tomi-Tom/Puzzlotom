/**
 * Point d'entrée temps réel pour un hébergement en fonctions (Vercel).
 *
 * Voir `docs/HEBERGEMENT.md` : ce jeu supporte moins bien que les autres d'être
 * hébergé ainsi, parce qu'il garde une image en mémoire. Le solo n'en souffre
 * pas ; le multijoueur oui, jusqu'à la migration vers un processus persistant.
 */

import { createPuzzlotomServer } from '../packages/server/src/app.js'

export default createPuzzlotomServer()
