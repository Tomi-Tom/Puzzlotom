/**
 * Le plateau : le cadre, les pièces, et la main qui les déplace.
 *
 * Tout ce fichier est organisé autour d'une contrainte : **un glissement ne doit
 * jamais passer par React**. Cinq cents pièces à l'écran, soixante images par
 * seconde, et un rendu complet à chaque image, cela fait trente mille rendus de
 * composant par seconde. Aucun navigateur ne suit.
 *
 * La parade tient en trois points.
 *
 * — Chaque pièce s'enregistre dans un registre de nœuds DOM au montage. Pendant
 *   un glissement, on écrit directement dans `style.transform` des nœuds
 *   concernés. React ne sait rien de ce qui se passe.
 * — Le lâcher, lui, passe par le magasin et par le serveur : c'est le seul
 *   moment où la vérité change, et il n'arrive qu'une fois par pièce déplacée.
 * — Les glissements des *autres* joueurs suivent exactement le même chemin, à
 *   partir des messages `drag` : on écrit dans le DOM, on ne rerend rien.
 *
 * Le zoom et le déplacement du plateau vivent aussi dans une transformation CSS
 * unique, appliquée au conteneur : déplacer le plateau ne coûte donc rien, quel
 * que soit le nombre de pièces.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';

import { type GameView, type PieceView, type RoomView } from '@puzzlotom/engine';

import { act, drag } from '../lib/actions.js';
import { BOX, OVER, piecePath } from '../lib/shape.js';
import { colorOf, useStore } from '../lib/store.js';

/** Taille du cadre à l'écran, en pixels, avant zoom. */
const FRAME_PX = 620;

/** Bornes du zoom. En dessous, on ne distingue plus les pièces. */
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 3;

interface View {
  zoom: number;
  x: number;
  y: number;
}

/**
 * Les deux aides du plateau, chacune sur sa touche.
 *
 * **M — le fantôme.** L'image entière, très pâle, posée dans le cadre. C'est le
 * calque qu'on glisse sous un vrai puzzle quand on débute : on ne triche pas,
 * on se repère. Elle rend surtout jouables les images à grands aplats — un ciel,
 * une mer — où rien ne distingue deux pièces voisines.
 *
 * **N — la trame.** Le contour de chaque emplacement, sans l'image. Elle répond
 * à l'autre question, qui n'est pas « quelle image » mais « quelle forme » : on
 * cherche une pièce à deux bosses et deux creux, et la trame montre où de telles
 * cases attendent.
 *
 * Les deux sont indépendantes et cumulables. Aucune ne dit *quelle* pièce va où :
 * c'est la limite, et elle est nette.
 */
type Aid = { ghost: boolean; grid: boolean };

export function Board({ room, game }: { room: RoomView; game: GameView }): JSX.Element {
  const image = useStore((state) => state.image);
  const playerId = useStore((state) => state.playerId);
  const nudge = useStore((state) => state.nudge);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  /** Les nœuds de chaque pièce, pour les bouger sans passer par React. */
  const nodes = useRef(new Map<number, HTMLDivElement>());

  const [aid, setAid] = useState<Aid>({ ghost: false, grid: false });

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      const key = event.key.toLowerCase();
      if (key === 'm') setAid((current) => ({ ...current, ghost: !current.ghost }));
      if (key === 'n') setAid((current) => ({ ...current, grid: !current.grid }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;

  // Les gestionnaires d'évènements vivent hors du rendu : ils lisent les
  // dimensions par une référence plutôt que par une fermeture, sans quoi ils
  // travailleraient sur le cadre du rendu précédent.
  const frameRef = useRef({ w: FRAME_PX, h: FRAME_PX });
  const frameElementRef = useRef<HTMLDivElement>(null);

  /**
   * Le cadre, aux proportions de l'image.
   *
   * La hauteur se déduit du format réel de la photo, pas de la grille : une
   * grille de huit sur six sur une image 3:2 donne des cellules carrées, et
   * c'est justement ce qu'on veut — mais le cadre, lui, doit rester en 3:2.
   * Le déduire de `rows × cellH / cols × cellW` donnait toujours un carré,
   * puisque les deux valent un par construction.
   */
  const ratio = image === null ? 1.5 : image.naturalWidth / image.naturalHeight;
  const frame = { w: FRAME_PX, h: FRAME_PX / ratio };
  const cell = { w: frame.w * game.grid.cellW, h: frame.h * game.grid.cellH };

  /* --- Le déplacement d'une pièce ---------------------------------------- */

  const dragState = useRef<{
    piece: number;
    group: number;
    ids: number[];
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    dx: number;
    dy: number;
  } | null>(null);

  /** Écrit la position d'une pièce dans le DOM, sans rendu. */
  const paint = useCallback(
    (piece: PieceView, dx: number, dy: number) => {
      const node = nodes.current.get(piece.id);
      if (node === undefined) return;
      const x = (piece.at.x + dx) * frame.w - OVER * cell.w;
      const y = (piece.at.y + dy) * frame.h - OVER * cell.h;
      node.style.transform = `translate3d(${String(x)}px, ${String(y)}px, 0)`;
    },
    [frame.w, frame.h, cell.w, cell.h],
  );

  const onPointerDown = useCallback(
    (event: React.PointerEvent, piece: PieceView) => {
      if (piece.placed) return;
      if (piece.heldBy !== null && piece.heldBy !== playerId) return;
      event.stopPropagation();
      (event.target as Element).setPointerCapture?.(event.pointerId);

      const ids = game.pieces.filter((entry) => entry.group === piece.group).map((entry) => entry.id);
      dragState.current = {
        piece: piece.id,
        group: piece.group,
        ids,
        startX: event.clientX,
        startY: event.clientY,
        originX: piece.at.x,
        originY: piece.at.y,
        dx: 0,
        dy: 0,
      };
      act({ type: 'grab', piece: piece.id });

      // Le groupe saisi passe au-dessus de tout le reste, sinon il disparaît
      // sous les pièces qu'il traverse.
      for (const id of ids) {
        const node = nodes.current.get(id);
        if (node !== undefined) {
          node.style.zIndex = '900';
          node.classList.add('piece--lifted');
        }
      }
    },
    [game.pieces, playerId],
  );

  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      const state = dragState.current;
      if (state === null) return;
      const zoom = viewRef.current.zoom;
      state.dx = (event.clientX - state.startX) / (frameRef.current.w * zoom);
      state.dy = (event.clientY - state.startY) / (frameRef.current.h * zoom);

      for (const id of state.ids) {
        const piece = game.pieces[id];
        if (piece !== undefined) paint(piece, state.dx, state.dy);
      }
      drag(state.piece, state.originX + state.dx, state.originY + state.dy);
    };

    const onUp = (): void => {
      const state = dragState.current;
      if (state === null) return;
      dragState.current = null;

      for (const id of state.ids) {
        const node = nodes.current.get(id);
        if (node !== undefined) {
          node.style.zIndex = '';
          node.classList.remove('piece--lifted');
        }
      }

      const to = { x: state.originX + state.dx, y: state.originY + state.dy };
      // On pose d'abord chez soi, on prévient ensuite : le geste doit répondre
      // sans attendre le réseau.
      nudge(state.ids, state.dx, state.dy);
      act({ type: 'drop', piece: state.piece, to });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [game.pieces, paint, nudge]);

  /* --- Le retour du geste -------------------------------------------------- */

  /**
   * Ce qui vient d'être posé s'anime, une fois.
   *
   * On compare le nombre de pièces posées d'un rendu à l'autre : quand il monte,
   * les nouvelles pulsent et le cadre s'allume. Sans ce retour, une pièce qui
   * s'aimante ne se distingue pas d'une pièce simplement lâchée là, et l'on
   * repose la même dix fois pour en être sûr.
   */
  const placedBefore = useRef<Set<number>>(new Set());

  useEffect(() => {
    const now = new Set(game.pieces.filter((piece) => piece.placed).map((piece) => piece.id));
    const fresh = [...now].filter((id) => !placedBefore.current.has(id));
    placedBefore.current = now;
    if (fresh.length === 0) return;

    for (const id of fresh) {
      const node = nodes.current.get(id);
      if (node === undefined) continue;
      node.classList.remove('piece--snap');
      // Forcer un reflux relance l'animation même si la classe y était déjà.
      void node.offsetWidth;
      node.classList.add('piece--snap');
    }

    const frameNode = frameElementRef.current;
    if (frameNode !== null) {
      frameNode.classList.remove('board-frame--hit');
      void frameNode.offsetWidth;
      frameNode.classList.add('board-frame--hit');
    }
  }, [game.pieces]);

  /* --- Les glissements des autres ---------------------------------------- */

  useEffect(() => {
    const unsubscribe = useStore.subscribe((state, previous) => {
      if (state.dragging === previous.dragging) return;
      for (const [key, ghost] of Object.entries(state.dragging)) {
        const id = Number(key);
        const piece = game.pieces[id];
        if (piece === undefined) continue;
        const ids = game.pieces.filter((entry) => entry.group === piece.group).map((e) => e.id);
        const dx = ghost.x - piece.at.x;
        const dy = ghost.y - piece.at.y;
        for (const other of ids) {
          const entry = game.pieces[other];
          if (entry !== undefined) paint(entry, dx, dy);
        }
      }
    });
    return unsubscribe;
  }, [game.pieces, paint]);

  /* --- Le plateau : zoom et déplacement ---------------------------------- */

  const panning = useRef<{ x: number; y: number; viewX: number; viewY: number } | null>(null);

  const onSurfaceDown = useCallback((event: React.PointerEvent) => {
    panning.current = {
      x: event.clientX,
      y: event.clientY,
      viewX: viewRef.current.x,
      viewY: viewRef.current.y,
    };
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      const pan = panning.current;
      if (pan === null || dragState.current !== null) return;
      setView((current) => ({
        ...current,
        x: pan.viewX + (event.clientX - pan.x),
        y: pan.viewY + (event.clientY - pan.y),
      }));
    };
    const onUp = (): void => {
      panning.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const onWheel = useCallback((event: React.WheelEvent) => {
    const factor = event.deltaY > 0 ? 0.9 : 1.1;
    setView((current) => ({
      ...current,
      zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, current.zoom * factor)),
    }));
  }, []);

  /** Recentre et ajuste pour que tout le plateau tienne à l'écran. */
  const fit = useCallback(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    const box = surface.getBoundingClientRect();
    // Le plateau fait trois cadres de large : on veut le voir en entier.
    const zoom = Math.min(box.width / (frameRef.current.w * 3), box.height / (frameRef.current.h * 3));
    setView({ zoom: Math.max(ZOOM_MIN, zoom), x: 0, y: 0 });
  }, []);

  frameRef.current = frame;

  useEffect(() => {
    fit();
  }, [fit, image]);

  /* --- Le rendu ----------------------------------------------------------- */

  // Les chemins ne dépendent que des bords : les calculer une fois évite de
  // reconstruire cinq cents chaînes à chaque rendu.
  const paths = useMemo(
    () => new Map(game.pieces.map((piece) => [piece.id, piecePath(piece.edges)])),
    [game.pieces],
  );

  const source = image?.src ?? '';

  return (
    <div
      ref={surfaceRef}
      className="board-surface"
      onPointerDown={onSurfaceDown}
      onWheel={onWheel}
    >
      <div
        ref={worldRef}
        className="board-world"
        style={{
          transform: `translate3d(${String(view.x)}px, ${String(view.y)}px, 0) scale(${String(view.zoom)})`,
        }}
      >
        {/* Le cadre : là où le puzzle doit se reconstituer. */}
        <div
          ref={frameElementRef}
          className="board-frame"
          style={{ width: frame.w, height: frame.h }}
        />

        {/* Le fantôme, sous tout le reste : on doit voir les pièces par-dessus. */}
        {aid.ghost && source !== '' && (
          <div
            className="board-ghost"
            style={{ width: frame.w, height: frame.h, backgroundImage: `url(${source})` }}
            aria-hidden="true"
          />
        )}

        {/* La trame : un contour par emplacement encore vide. */}
        {aid.grid && (
          <svg
            className="board-grid"
            width={frame.w}
            height={frame.h}
            viewBox={`0 0 ${String(frame.w)} ${String(frame.h)}`}
            aria-hidden="true"
          >
            {game.pieces
              .filter((piece) => !piece.placed)
              .map((piece) => (
                <path
                  key={piece.id}
                  d={movePath(paths.get(piece.id) ?? '', piece, cell)}
                  className="board-slot"
                />
              ))}
          </svg>
        )}

        {game.pieces.map((piece) => {
          const held = piece.heldBy !== null && piece.heldBy !== playerId;
          return (
            <div
              key={piece.id}
              ref={(node) => {
                if (node === null) nodes.current.delete(piece.id);
                else nodes.current.set(piece.id, node);
              }}
              className={`piece${piece.placed ? ' piece--placed' : ''}${held ? ' piece--held' : ''}`}
              style={{
                width: cell.w * BOX,
                height: cell.h * BOX,
                transform: `translate3d(${String(piece.at.x * frame.w - OVER * cell.w)}px, ${String(piece.at.y * frame.h - OVER * cell.h)}px, 0)`,
                zIndex: piece.placed ? 1 : 10,
                ['--held-color' as string]: held ? colorOf(room, piece.heldBy) : 'transparent',
              }}
              onPointerDown={(event) => onPointerDown(event, piece)}
            >
              <svg viewBox={`0 0 ${String(BOX)} ${String(BOX)}`} className="piece-svg">
                <defs>
                  <clipPath id={`clip-${String(piece.id)}`} clipPathUnits="objectBoundingBox">
                    <path d={scalePath(paths.get(piece.id) ?? '', 1 / BOX)} />
                  </clipPath>
                </defs>
              </svg>
              <div
                className="piece-face"
                style={{
                  clipPath: `url(#clip-${String(piece.id)})`,
                  backgroundImage: `url(${source})`,
                  // L'image entière est posée derrière chaque pièce, décalée
                  // pour que la bonne portion tombe dans la découpe. Une seule
                  // image en mémoire, quel que soit le nombre de pièces.
                  backgroundSize: `${String(frame.w)}px ${String(frame.h)}px`,
                  backgroundPosition: `${String(-piece.col * cell.w + OVER * cell.w)}px ${String(-piece.row * cell.h + OVER * cell.h)}px`,
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="board-tools">
        <button
          type="button"
          className={aid.ghost ? 'on' : ''}
          onClick={() => setAid((current) => ({ ...current, ghost: !current.ghost }))}
          title="Fantôme de l’image sous le cadre — touche M"
        >
          M
        </button>
        <button
          type="button"
          className={aid.grid ? 'on' : ''}
          onClick={() => setAid((current) => ({ ...current, grid: !current.grid }))}
          title="Trame des emplacements — touche N"
        >
          N
        </button>
        <button type="button" onClick={fit} title="Tout voir">
          ⤢
        </button>
        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, zoom: Math.min(ZOOM_MAX, v.zoom * 1.25) }))}
          title="Agrandir"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, zoom: Math.max(ZOOM_MIN, v.zoom / 1.25) }))}
          title="Réduire"
        >
          −
        </button>
      </div>
    </div>
  );
}

/**
 * Ramène un chemin tracé en unités de cellule dans un carré unité.
 *
 * `clipPathUnits="objectBoundingBox"` attend des coordonnées entre zéro et un ;
 * le chemin, lui, est décrit dans la boîte élargie par le débord des
 * languettes. Une division suffit, et elle vit ici plutôt que dans le tracé :
 * le dessin d'une pièce doit rester lisible sans penser au découpage CSS.
 */
/**
 * Le contour d'un emplacement, à sa place dans le cadre.
 *
 * Le chemin d'une pièce est tracé en unités de cellule dans une boîte élargie
 * par le débord des languettes ; on le met à l'échelle et on le décale vers la
 * case correspondante. C'est le même tracé que la pièce elle-même : la trame
 * montre donc exactement la forme attendue, et non une approximation carrée.
 */
function movePath(path: string, piece: PieceView, cell: { w: number; h: number }): string {
  const dx = piece.col * cell.w - OVER * cell.w;
  const dy = piece.row * cell.h - OVER * cell.h;
  let axis = 0;
  return path.replace(/-?\d*\.?\d+/g, (value) => {
    // Les coordonnées vont par paires : la première est un x, la seconde un y.
    const n = Number(value);
    const scaled = axis % 2 === 0 ? n * cell.w + dx : n * cell.h + dy;
    axis += 1;
    return scaled.toFixed(2);
  });
}

function scalePath(path: string, factor: number): string {
  return path.replace(/-?\d*\.?\d+/g, (value) => (Number(value) * factor).toFixed(5));
}
