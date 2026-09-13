import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import '@testing-library/jest-dom/vitest';

// Sans `globals: true`, testing-library ne trouve pas `afterEach` et ne
// démonte rien entre deux tests : le rendu du précédent resterait dans le
// document, et `getByTestId` trouverait deux fois la même pièce.
afterEach(cleanup);
