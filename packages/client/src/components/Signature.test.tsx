import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Signature } from './Signature.js';

describe('Signature', () => {
  it('affiche un lien vers le site de l’auteur, dans un nouvel onglet', () => {
    render(<Signature />);
    const link = screen.getByRole('link', { name: 'Tomi-Tom' });
    expect(link).toHaveAttribute('href', 'https://www.tombp.fr');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
