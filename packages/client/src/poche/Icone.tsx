/** Les pictogrammes du labo, au trait : un seul dessin par idée. */

import type { JSX } from 'react';

const TRACES = {
  carnet: 'M6 4h12v16H6z M9 8h6 M9 12h6 M9 16h3 M3.5 7.5h4 M3.5 12h4 M3.5 16.5h4',
  loupe: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13 M15.5 15.5L21 21 M10.5 7.8v5.4 M7.8 10.5h5.4',
  recul: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  etaler: 'M5 15l7-7l7 7',
  replier: 'M5 9l7 7l7-7',
  partager: 'M12 15V3 M7.5 7L12 3l4.5 4 M5 12v8h14v-8',
  photo: 'M3 7h4l2-3h6l2 3h4v13H3z M12 9.5a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  porte: 'M14 4H5v16h9 M10 12h11 M17 8l4 4l-4 4',
  aide: 'M8.6 9a3.4 3.4 0 1 1 5 3c-1.1.7-1.6 1.2-1.6 2.6 M12 18.4v.2',
  effacer: 'M9 5h12v14H9l-6-7z M12.5 9.5l5 5 M17.5 9.5l-5 5',
} as const;

export function Icone({ nom }: { nom: keyof typeof TRACES }): JSX.Element {
  return (
    <svg className="icone" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRACES[nom]} />
    </svg>
  );
}
