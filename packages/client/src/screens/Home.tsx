/**
 * L'accueil : le labo à 22 h, et la photo du joueur qui se révèle dans le bac.
 *
 * L'image reste la décision qui donne envie de jouer, et c'est elle qui prend
 * la place : le bac est au centre du plan de travail, sous la lampe, et c'est
 * tout le bac qui sert à choisir. Le reste est rangé à droite, sous
 * l'enseigne, dans l'ordre où on le règle : le nom sur un ruban de masquage,
 * le nombre de pièces sur la minuterie, puis « Ouvrir la table ». La planche
 * contact, sous le bac, garde les photos déjà choisies pendant la visite.
 *
 * Le glisser-déposer et le collage sont acceptés partout sur la page : une
 * image qu'on veut mettre en puzzle est presque toujours déjà dans le
 * presse-papier ou sous la souris.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { DEFAULT_OPTIONS, gridFor, type PuzzleOptions } from '@puzzlotom/engine';

import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Signature } from '../components/Signature.js';
import { Bac } from '../decor/Bac.js';
import { Enseigne } from '../decor/Labo.js';
import { Minuterie } from '../decor/Minuterie.js';
import { createTable, joinTable } from '../lib/actions.js';
import { loadName } from '../lib/identity.js';
import { humanBytes, prepareImage, type PreparedImage } from '../lib/image.js';
import { useStore } from '../lib/store.js';
import { AccueilPoche } from '../poche/AccueilPoche.js';
import { usePoche } from '../poche/ecran.js';

/**
 * La planche contact de la visite : les photos déjà choisies, la plus récente
 * en premier. En mémoire seulement — une photo ne quitte jamais l'appareil
 * sans qu'on ouvre une table, et elle ne s'écrit pas non plus sur le disque.
 */
const planche: Array<{ id: number; image: PreparedImage }> = [];
const CASES = 4;
let tirages = 0;

export function Home({ initialCode }: { initialCode: string }): JSX.Element {
  const pushNotice = useStore((state) => state.pushNotice);
  const poche = usePoche();
  const [name, setName] = useState(() => loadName());
  const [code, setCode] = useState(initialCode);
  // Arrivé par un lien d'invitation, on rejoint ; sinon on ouvre sa table.
  const [mode, setMode] = useState<'create' | 'join'>(initialCode === '' ? 'create' : 'join');
  const [options, setOptions] = useState<PuzzleOptions>(DEFAULT_OPTIONS);
  const [picture, setPicture] = useState<PreparedImage | null>(() => planche[0]?.image ?? null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const take = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      setBusy(true);
      try {
        const prepared = await prepareImage(file);
        tirages += 1;
        planche.unshift({ id: tirages, image: prepared });
        planche.splice(CASES - 1);
        setPicture(prepared);
        setMode('create');
      } catch (error) {
        pushNotice(error instanceof Error ? error.message : 'Image refusée', 'error');
      } finally {
        setBusy(false);
      }
    },
    [pushNotice],
  );

  // Coller une image, ou la déposer n'importe où sur la page.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      const item = [...(event.clipboardData?.items ?? [])].find((entry) =>
        entry.type.startsWith('image/'),
      );
      if (item) void take(item.getAsFile());
    };
    const onOver = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const onDrop = (event: DragEvent): void => {
      const file = event.dataTransfer?.files[0];
      if (file === undefined) return;
      event.preventDefault();
      void take(file);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [take]);

  const grid = picture === null ? null : gridFor(options.pieces, picture.ratio);
  const realCount = grid === null ? options.pieces : grid.cols * grid.rows;

  const go = async (as: 'create' | 'join'): Promise<void> => {
    if (busy) return;
    setBusy(true);
    if (as === 'create') {
      if (picture === null) {
        pushNotice('Choisissez d’abord une photo', 'error');
        setBusy(false);
        return;
      }
      // L'image part après la création : la table doit exister pour la recevoir.
      useStore.setState({ image: null });
      await createTable(name, options);
      const { sendImage } = await import('../lib/actions.js');
      await sendImage(picture.data, picture.name, picture.ratio);
    } else {
      await joinTable(code, name);
    }
    setBusy(false);
  };

  const choisir = (): void => fileRef.current?.click();

  // Le même état, une autre composition : voir `poche/AccueilPoche.tsx`.
  if (poche !== 'non') {
    return (
      <AccueilPoche
        name={name}
        onName={setName}
        code={code}
        onCode={setCode}
        mode={mode}
        onMode={setMode}
        pieces={options.pieces}
        onPieces={(pieces) => setOptions((current) => ({ ...current, pieces }))}
        picture={picture}
        planche={planche}
        onPicture={setPicture}
        grid={grid}
        busy={busy}
        onChoisir={choisir}
        fileRef={fileRef}
        onFichier={(file) => void take(file)}
        onOuvrir={() => void go('create')}
        onRejoindre={() => void go('join')}
      />
    );
  }

  return (
    <div className="page page--accueil">
      <header className="labo-barre">
        <LienArcade id="TBP-008" />
        <Signature />
        {/* Le son à droite, le retour à gauche : la règle de placement du
            cadre commun, la même sur l'accueil et sur la table. */}
        <BoutonSon />
      </header>

      <Enseigne sousTitre="Labo occupé, on fait un puzzle" />

      <main className="accueil">
        <section
          className={`accueil-bac drop${picture === null ? '' : ' drop--filled'}`}
          aria-label="Votre photo"
        >
          <Bac image={picture?.data ?? null} legende="Révélateur, 20 °C">
            <button type="button" className="drop-cta" onClick={choisir}>
              {/*
                « Cliquez » ne veut rien dire sur un téléphone, et ni le dépôt
                ni le collage n'y existent : on dit l'action commune d'abord,
                et le reste comme un supplément.
              */}
              <span className="drop-text">Choisir une image</span>
              <span className="drop-hint">
                Depuis votre photothèque, votre appareil photo ou vos fichiers.
              </span>
            </button>
          </Bac>
          {picture !== null && (
            <p className="tirage-legende">
              <b>{picture.name}</b> · {picture.width} × {picture.height} ·{' '}
              {humanBytes(picture.bytes)}
            </p>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => void take(event.target.files?.[0])}
          />
        </section>

        <div className="planche">
          <div className="film" role="group" aria-label="Planche contact : vos photos">
            {planche.map(({ id, image }) => (
              <button
                key={id}
                type="button"
                className="film-case"
                aria-pressed={image === picture}
                aria-label={`Reprendre ${image.name}`}
                onClick={() => {
                  setPicture(image);
                  setMode('create');
                }}
              >
                <img src={image.data} alt="" />
                <span className="film-num">{String(11 + id)}A</span>
              </button>
            ))}
            <button type="button" className="film-case film-case--vide" onClick={choisir}>
              Votre photo…
            </button>
          </div>
          <p className="planche-note">
            Ou glissez-la n’importe où, ou collez-la. JPEG, PNG, WebP ou AVIF. Elle est
            réduite sur votre appareil, sans ses données de prise de vue — dont le lieu —, et
            ne part que vers ceux que vous invitez.
          </p>
        </div>

        <div className="accueil-colonne">
          <label className="ruban">
            <small>Tirage de</small>
            <input
              aria-label="Votre pseudo"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="votre nom"
              maxLength={16}
              autoComplete="nickname"
            />
          </label>

          <div className="minuterie">
            <Minuterie
              valeur={options.pieces}
              onChange={(pieces) => setOptions((current) => ({ ...current, pieces }))}
            />
            <div className="minuterie-dit">
              {grid === null ? (
                <p>
                  <b>{options.pieces} pièces</b>, ajustées au format de la photo pour qu’elles
                  restent carrées.
                </p>
              ) : (
                <p>
                  Sur votre photo : <b>{grid.cols} × {grid.rows}</b>, soit{' '}
                  <b>{realCount} pièces</b>.
                </p>
              )}
            </div>
          </div>

          <div className="actions">
            {mode === 'create' ? (
              <button
                type="button"
                className="btn btn--primary ouvrir"
                onClick={() => void go('create')}
                disabled={busy}
              >
                {busy ? 'Un instant…' : 'Ouvrir la table'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary ouvrir"
                onClick={() => void go('join')}
                disabled={busy || code.length !== 4}
              >
                {busy ? 'Un instant…' : 'Rejoindre la table'}
              </button>
            )}
            <div className="boite-code">
              <label htmlFor="code-table">
                {mode === 'join' ? 'Code de la table' : 'Rejoindre une table'}
              </label>
              <div className="boite-code-ligne">
                <input
                  id="code-table"
                  className="input--code"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
                  }}
                  placeholder="CODE"
                  maxLength={4}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && code.length === 4) void go('join');
                  }}
                />
                {mode === 'create' && (
                  <button
                    type="button"
                    disabled={busy || code.length !== 4}
                    onClick={() => void go('join')}
                  >
                    Entrer
                  </button>
                )}
              </div>
            </div>
          </div>
          {mode === 'join' && (
            <button type="button" className="lien-discret" onClick={() => setMode('create')}>
              Ou ouvrir votre propre table
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
