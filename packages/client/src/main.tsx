import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.js';
import { qualite } from './lib/qualite/index.js';
// Le cadre commun de la collection, puis la matière du jeu par-dessus : les
// quatre variables `--arcade-*` de styles.css lui donnent sa couleur.
import '@tombp/arcade/arcade.css';
import './styles.css';
import './chambre.css';

/*
 * Le palier de rendu : estimé tout de suite, mesuré une seconde et demie plus
 * tard, surveillé ensuite. Un changement décidé par l'automatique attend que
 * la table soit calme : aucune pièce en main.
 */
qualite({
  estCalme: () => document.querySelector('.piece--lifted') === null,
}).demarrer();

const root = document.getElementById('root');
if (root === null) throw new Error('Racine introuvable');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
