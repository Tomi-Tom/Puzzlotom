/**
 * L'étiqueteuse : composer le code d'une table, quatre lettres en relief.
 *
 * Le clavier du téléphone couvrirait la moitié de l'écran pour quatre
 * lettres, avec ses suggestions et ses minuscules. Les codes n'ont ni I ni O,
 * qui se lisent 1 et 0 : il reste vingt-quatre touches, six par rangée.
 */

import type { JSX } from 'react';

import { vibrer } from './ecran.js';
import { Icone } from './Icone.js';

const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function Etiqueteuse({
  code,
  onCode,
  onValider,
  busy,
}: {
  code: string;
  onCode: (code: string) => void;
  onValider: () => void;
  busy: boolean;
}): JSX.Element {
  return (
    <div className="etiqueteuse">
      <div className="etiqueteuse-haut">
        <p className="dymo" aria-label={`Code composé : ${code === '' ? 'aucune lettre' : code}`} role="status">
          {[0, 1, 2, 3].map((i) => (
            <b key={i} className={i === code.length ? 'suivante' : ''}>
              {code[i] ?? '·'}
            </b>
          ))}
        </p>
        <button
          type="button"
          className="etiqueteuse-effacer"
          onClick={() => onCode(code.slice(0, -1))}
          disabled={code === ''}
          aria-label="Effacer la dernière lettre"
        >
          <Icone nom="effacer" />
        </button>
      </div>
      <div className="etiqueteuse-touches" role="group" aria-label="Lettres">
        {[...LETTRES].map((lettre) => (
          <button
            key={lettre}
            type="button"
            disabled={code.length >= 4}
            onClick={() => {
              vibrer(6);
              onCode((code + lettre).slice(0, 4));
            }}
          >
            {lettre}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn btn--primary ouvrir"
        disabled={busy || code.length !== 4}
        onClick={onValider}
      >
        {busy ? 'Un instant…' : 'Rejoindre la table'}
      </button>
    </div>
  );
}
