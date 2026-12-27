/**
 * L'accueil au téléphone : une photo, un nombre, un bouton. Un seul écran.
 *
 * Le bac de révélateur garde la vedette et prend toute la place qui reste ;
 * il se touche en entier. Le bouton rouge dit toujours la prochaine étape —
 * choisir une photo, puis ouvrir la table — et il ne quitte pas le pouce.
 * Le code d'une table se compose sur l'étiqueteuse, pas au clavier : quatre
 * lettres parmi vingt-quatre.
 */

import { useState, type JSX, type RefObject } from 'react';

import type { Grid, PieceCount } from '@puzzlotom/engine';
import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Signature } from '../components/Signature.js';
import { Bac } from '../decor/Bac.js';
import type { PreparedImage } from '../lib/image.js';
import { Comptes } from './Comptes.js';
import { vibrer } from './ecran.js';
import { Etiqueteuse } from './Etiqueteuse.js';
import { Feuille } from './Feuille.js';
import { Icone } from './Icone.js';

export function AccueilPoche({
  name,
  onName,
  code,
  onCode,
  mode,
  onMode,
  pieces,
  onPieces,
  picture,
  planche,
  onPicture,
  grid,
  busy,
  onChoisir,
  fileRef,
  onFichier,
  onOuvrir,
  onRejoindre,
}: {
  name: string;
  onName: (name: string) => void;
  code: string;
  onCode: (code: string) => void;
  mode: 'create' | 'join';
  onMode: (mode: 'create' | 'join') => void;
  pieces: PieceCount;
  onPieces: (pieces: PieceCount) => void;
  picture: PreparedImage | null;
  planche: ReadonlyArray<{ id: number; image: PreparedImage }>;
  onPicture: (image: PreparedImage) => void;
  grid: Grid | null;
  busy: boolean;
  onChoisir: () => void;
  fileRef: RefObject<HTMLInputElement | null>;
  onFichier: (file: File | undefined) => void;
  onOuvrir: () => void;
  onRejoindre: () => void;
}): JSX.Element {
  const [feuille, setFeuille] = useState<'code' | 'aide' | null>(null);

  const ruban = (
    <label className="ruban">
      <small>Tirage de</small>
      <input
        aria-label="Votre pseudo"
        value={name}
        onChange={(event) => onName(event.target.value)}
        placeholder="votre nom"
        maxLength={16}
        autoComplete="nickname"
        enterKeyHint="done"
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );

  return (
    <div className="ap">
      <header className="ap-barre">
        <LienArcade id="TBP-008" />
        <button type="button" className="rond" onClick={() => setFeuille('aide')} aria-label="Comment ça marche, et votre photo">
          <Icone nom="aide" />
        </button>
        <BoutonSon />
      </header>

      <div className="ap-enseigne">
        <h1 className="enseigne-titre">Puzzlotom</h1>
        <p>Votre photo, en puzzle, seul ou à six</p>
      </div>

      {mode === 'join' ? (
        <section className="ap-invite" aria-label="Rejoindre une table">
          <p>On vous attend au labo</p>
          <button type="button" className="dymo" onClick={() => setFeuille('code')} aria-label={`Code de la table : ${code === '' ? 'à composer' : code}`}>
            {[0, 1, 2, 3].map((i) => (
              <b key={i}>{code[i] ?? '·'}</b>
            ))}
          </button>
          <small>Code de la table</small>
        </section>
      ) : (
        <section className={`ap-bac${picture === null ? '' : ' ap-bac--pleine'}`} aria-label="Votre photo">
          <Bac image={picture?.data ?? null} legende={picture === null ? 'Révélateur, 20 °C' : 'Toucher pour changer'}>
            <span className="drop-cta" aria-hidden="true">
              <Icone nom="photo" />
              <span className="drop-text">Choisir une photo</span>
            </span>
          </Bac>
          <button
            type="button"
            className="ap-bac-touche"
            onClick={onChoisir}
            aria-label={picture === null ? 'Choisir une photo' : `Changer de photo (${picture.name})`}
          />
          {planche.length > 1 && (
            <div className="ap-film" role="group" aria-label="Vos dernières photos">
              {planche.map(({ id, image }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={image === picture}
                  aria-label={`Reprendre ${image.name}`}
                  onClick={() => {
                    vibrer(7);
                    onPicture(image);
                  }}
                >
                  <img src={image.data} alt="" />
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          onFichier(event.target.files?.[0]);
          // Reprendre la même photo doit marcher aussi.
          event.target.value = '';
        }}
      />

      <div className="ap-reglages">
        {ruban}
        {mode === 'create' && (
          <div className="ap-comptes">
            <p>
              Pièces
              {grid !== null && (
                <b>
                  {grid.cols} × {grid.rows}, soit {grid.cols * grid.rows}
                </b>
              )}
            </p>
            <Comptes valeur={pieces} onChange={onPieces} />
          </div>
        )}
      </div>

      <div className="ap-actions">
        {mode === 'create' ? (
          <>
            <button type="button" className="ap-second" onClick={() => setFeuille('code')}>
              J’ai un code
            </button>
            <button
              type="button"
              className="btn btn--primary ouvrir"
              onClick={picture === null ? onChoisir : onOuvrir}
              disabled={busy}
            >
              {busy ? 'Un instant…' : picture === null ? 'Choisir une photo' : 'Ouvrir la table'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ap-second" onClick={() => onMode('create')}>
              Ma propre table
            </button>
            <button
              type="button"
              className="btn btn--primary ouvrir"
              onClick={code.length === 4 ? onRejoindre : () => setFeuille('code')}
              disabled={busy}
            >
              {busy ? 'Un instant…' : code.length === 4 ? 'Rejoindre la table' : 'Composer le code'}
            </button>
          </>
        )}
      </div>

      {feuille === 'code' && (
        <Feuille titre="Rejoindre une table" onFermer={() => setFeuille(null)}>
          <Etiqueteuse code={code} onCode={onCode} busy={busy} onValider={onRejoindre} />
        </Feuille>
      )}
      {feuille === 'aide' && (
        <Feuille titre="Le labo, en trois gestes" onFermer={() => setFeuille(null)}>
          <ol className="ap-aide">
            <li>
              <b>Tirez</b> une pièce de la réserve vers le cadre, et lâchez-la sur sa case.
            </li>
            <li>
              <b>Attendez</b> au-dessus d’une zone : si les cases sont petites, l’agrandisseur descend tout seul.
            </li>
            <li>
              Ou <b>touchez</b> une pièce, puis touchez sa place.
            </li>
          </ol>
          <h3>Votre photo reste à vous</h3>
          <p>
            Elle est réduite sur votre téléphone, débarrassée de ses données de prise de vue, dont le lieu, et ne part
            que vers ceux que vous invitez. JPEG, PNG, WebP ou AVIF.
          </p>
          <Signature />
        </Feuille>
      )}
    </div>
  );
}
