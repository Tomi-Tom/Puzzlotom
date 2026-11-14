import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Home } from './Home.js';

/**
 * L'accueil, dans l'ordre où il se lit.
 *
 * jsdom ne calcule pas de mise en page — `getBoundingClientRect` rend des
 * zéros — donc rien ici ne mesure une position en pixels : ces tests tiennent
 * l'**ordre** et la **révélation progressive**, qui sont ce qui pousse le
 * bouton principal sous le pli quand on les perd. La position réelle aux trois
 * formats se vérifie à la tâche 6.3, avec un vrai moteur de rendu.
 */
describe('l’accueil', () => {
  it('invite d’abord à choisir une image, dans le bac', () => {
    render(<Home initialCode="" />);
    expect(screen.getByText('Choisir une image')).toBeInTheDocument();
  });

  it('pose le dépôt d’image avant le bouton principal', () => {
    render(<Home initialCode="" />);
    const drop = screen.getByText('Choisir une image');
    const bouton = screen.getByRole('button', { name: /ouvrir la table/i });
    expect(drop.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('arrivé par une invitation, propose de rejoindre avec pseudo et code', async () => {
    const user = userEvent.setup();
    render(<Home initialCode="ABCD" />);
    expect(screen.getByLabelText('Votre pseudo')).toBeInTheDocument();
    expect(screen.getByText('Code de la table')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ouvrir votre propre table/i }));
    expect(screen.getByRole('button', { name: /ouvrir la table/i })).toBeInTheDocument();
  });
});
