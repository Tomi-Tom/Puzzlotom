/**
 * L'accueil : choisir une image, un nombre de pièces, et ouvrir la table.
 *
 * L'image se choisit **avant** de créer la table, et c'est délibéré : c'est la
 * décision qui donne envie de jouer. Demander un pseudo, puis un code, puis un
 * réglage, et seulement ensuite « choisissez une photo » ferait passer le seul
 * moment plaisant en dernier.
 *
 * Le glisser-déposer et le collage sont acceptés au même titre que le bouton :
 * une image qu'on veut mettre en puzzle est presque toujours déjà dans le
 * presse-papier ou sous la souris.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { DEFAULT_OPTIONS, PIECE_COUNTS, gridFor, type PuzzleOptions } from '@puzzlotom/engine';

import { BoutonSon, LienArcade } from '@tombp/arcade';

import { Signature } from '../components/Signature.js';
import { createTable, joinTable } from '../lib/actions.js';
import { loadName } from '../lib/identity.js';
import { humanBytes, prepareImage, type PreparedImage } from '../lib/image.js';
import { useStore } from '../lib/store.js';

export function Home({ initialCode }: { initialCode: string }): JSX.Element {
  const pushNotice = useStore((state) => state.pushNotice);
  const [name, setName] = useState(() => loadName());
  const [code, setCode] = useState(initialCode);
  const [mode, setMode] = useState<'create' | 'join'>(initialCode === '' ? 'create' : 'join');
  const [options, setOptions] = useState<PuzzleOptions>(DEFAULT_OPTIONS);
  const [picture, setPicture] = useState<PreparedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const take = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      setBusy(true);
      try {
        setPicture(await prepareImage(file));
      } catch (error) {
        pushNotice(error instanceof Error ? error.message : 'Image refusée', 'error');
      } finally {
        setBusy(false);
      }
    },
    [pushNotice],
  );

  // Coller une image : le geste le plus court quand elle vient d'une capture.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      const item = [...(event.clipboardData?.items ?? [])].find((entry) =>
        entry.type.startsWith('image/'),
      );
      if (item) void take(item.getAsFile());
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [take]);

  const grid = picture === null ? null : gridFor(options.pieces, picture.ratio);
  const realCount = grid === null ? options.pieces : grid.cols * grid.rows;

  const go = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    if (mode === 'create') {
      if (picture === null) {
        pushNotice('Choisissez d’abord une image', 'error');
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

  return (
    <div className="page">
      <main className="sheet">
        <header className="home-head">
          <div className="row home-head-bar">
            <LienArcade id="TBP-008" />
            <Signature />
            {/* Le son à droite, le retour à gauche : la règle de placement du
                cadre commun, la même sur l'accueil et sur la table. */}
            <BoutonSon />
          </div>
          <h1 className="title">Puzzlotom</h1>
          <p className="lede">
            Votre image, découpée en pièces, à reconstituer seul ou à plusieurs sur la même
            table. Personne ne voit la photo avant vous : elle part de votre écran vers ceux
            que vous invitez, et nulle part ailleurs.
          </p>
        </header>

        <section className="card">
          <div className="tabs" role="tablist">
            {(['create', 'join'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={`tab${mode === id ? ' tab--on' : ''}`}
                onClick={() => setMode(id)}
              >
                {id === 'create' ? 'Nouvelle table' : 'Rejoindre'}
              </button>
            ))}
          </div>

          {mode === 'join' ? (
            <>
              <label className="field">
                <span className="field-label">Votre pseudo</span>
                <input
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Tom"
                  maxLength={16}
                />
              </label>

              <label className="field">
                <span className="field-label">Code de la table</span>
                <input
                  className="input input--code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 4))}
                  placeholder="ABCD"
                  maxLength={4}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void go();
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <div
                className={`drop${picture === null ? '' : ' drop--filled'}`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void take(event.dataTransfer.files[0]);
                }}
                onClick={() => fileRef.current?.click()}
              >
                {picture === null ? (
                  <>
                    <span className="drop-icon" aria-hidden="true">🖼</span>
                    {/*
                      « Cliquez » ne veut rien dire sur un téléphone, et ni le
                      dépôt ni le collage n'y existent : le seul geste possible
                      y est celui qu'on nomme en premier. On dit donc l'action
                      commune d'abord, et le reste comme un supplément.
                    */}
                    <span className="drop-text">Choisir une image</span>
                    <span className="drop-hint">
                      Depuis votre photothèque, votre appareil photo ou vos fichiers. Sur
                      ordinateur, vous pouvez aussi la déposer ici ou la coller. JPEG, PNG, WebP
                      ou AVIF. Elle est réduite sur votre appareil avant d’être envoyée, et ses
                      données de prise de vue — dont le lieu — sont retirées au passage.
                    </span>
                  </>
                ) : (
                  <>
                    <img className="drop-preview" src={picture.data} alt="Aperçu de votre image" />
                    <span className="drop-text">{picture.name}</span>
                    <span className="drop-hint">
                      {picture.width} × {picture.height} · {humanBytes(picture.bytes)} · appuyez
                      pour changer
                    </span>
                  </>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => void take(event.target.files?.[0])}
                />
              </div>

              {/*
                Tant qu'aucune image n'est choisie, il n'y a rien d'autre à
                décider : le dépôt prend l'écran, et le bouton reste juste en
                dessous. Le pseudo et le nombre de pièces ne descendent la page
                qu'une fois la seule décision qui compte prise.
              */}
              {picture !== null && (
                <>
                  <label className="field">
                    <span className="field-label">Votre pseudo</span>
                    <input
                      className="input"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Tom"
                      maxLength={16}
                    />
                  </label>

                  <div className="field">
                    <span className="field-label">Nombre de pièces</span>
                    <div className="chips">
                      {PIECE_COUNTS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={`chip${options.pieces === count ? ' chip--on' : ''}`}
                          onClick={() => setOptions((current) => ({ ...current, pieces: count }))}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                    {grid !== null && (
                      <p className="hint">
                        Sur votre image : {grid.cols} × {grid.rows}, soit{' '}
                        <strong>{realCount} pièces</strong>. Le compte s’ajuste au format pour
                        que les pièces restent carrées.
                      </p>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void go()}
            disabled={busy || (mode === 'join' && code.length !== 4)}
          >
            {busy
              ? 'Un instant…'
              : mode === 'create'
                ? 'Ouvrir la table'
                : 'Rejoindre la table'}
          </button>
        </section>
      </main>
    </div>
  );
}
