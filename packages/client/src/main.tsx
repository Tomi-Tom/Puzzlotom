import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.js';
// Le cadre commun de la collection, puis la matière du jeu par-dessus : les
// quatre variables `--arcade-*` de styles.css lui donnent sa couleur.
import '@tombp/arcade/arcade.css';
import './styles.css';

const root = document.getElementById('root');
if (root === null) throw new Error('Racine introuvable');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
