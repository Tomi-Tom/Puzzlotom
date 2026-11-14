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
 * que soit le nombre de pièces. Elle non plus ne passe pas par React pendant le
 * geste — un `setState` par image redessinait les cinq cents pièces pour ne
 * changer qu'une seule chaîne de caractères, et le plateau traînait derrière le
 * doigt. On écrit dans le nœud, et l'on ne prévient React qu'au relâcher.
 *
 * Au doigt, trois gestes cohabitent sur la même surface et doivent être
 * distingués sans ambiguïté, parce qu'un seul contresens rend le jeu injouable :
 *
 * — **un doigt sur une pièce** la déplace ;
 * — **un doigt sur le feutre** déplace le plateau ;
 * — **deux doigts** pincent pour zoomer, où qu'ils se posent.
 *
 * D'où le registre de pointeurs : on ne se contente pas du dernier évènement
 * reçu. Sans lui, le deuxième doigt d'un pincement était pris pour un nouveau
 * déplacement du plateau, et le plateau sautait de cent pixels à chaque pince.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';

import { isBorder, type GameView, type PieceView, type RoomView } from '@puzzlotom/engine';

import { decoupe, toc } from '../audio/bruitages.js';
import { act, drag } from '../lib/actions.js';
import { BOX, OVER, piecePath } from '../lib/shape.js';
import { colorOf, useStore } from '../lib/store.js';
import { computeFitView } from '../lib/viewport.js';
import { ChoixRendu } from './ChoixRendu.js';
import { Mains } from './Mains.js';

/** Taille du cadre à l'écran, en pixels, avant zoom. */
const FRAME_PX = 620;

/** Bornes du zoom. En dessous, on ne distingue plus les pièces. */
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 3;

/**
 * De combien la pièce saisie au doigt monte au-dessus du doigt, en pixels.
 *
 * À la souris, le curseur est une pointe d'un pixel et l'on voit ce qu'on
 * déplace. Au doigt, la pulpe fait bien un centimètre et couvre exactement la
 * pièce qu'on essaie de placer : on assemble à l'aveugle, et l'on retire son
 * doigt tous les deux gestes pour vérifier. Quarante-quatre pixels suffisent à
 * dégager la vue sans que la pièce paraisse décrochée de la main.
 *
 * Le décalage entre dans la position réelle, pas seulement dans l'affichage :
 * une pièce qui redescendrait au relâcher démentirait ce qu'on vient de viser.
 */
const TOUCH_LIFT_PX = 44;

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
 * **Bords d'abord.** Un liseré de laiton sur les pièces qui touchent le cadre.
 * C'est la première chose qu'on fait devant un vrai puzzle — le contour — et
 * c'est la seule aide qui ne montre pas l'image : elle ne dit pas où va une
 * pièce, elle dit par où commencer.
 *
 * Les trois sont indépendantes et cumulables. Aucune ne dit *quelle* pièce va
 * où : c'est la limite, et elle est nette.
 */
type Aid = { ghost: boolean; grid: boolean; border: boolean };

export function Board({ room, game }: { room: RoomView; game: GameView }): JSX.Element {
  const image = useStore((state) => state.image);
  const playerId = useStore((state) => state.playerId);
  const nudge = useStore((state) => state.nudge);
  /*
   * Le plateau ne s'abonne **pas** aux fantômes : chaque message `drag` d'un
   * autre joueur le rerendait en entier, cinq cents pièces vingt fois par
   * seconde. L'abonnement impératif plus bas peint les pièces, et les gants
   * ont leur propre composant (`Mains.tsx`).
   */

  const surfaceRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  /** Les nœuds de chaque pièce, pour les bouger sans passer par React. */
  const nodes = useRef(new Map<number, HTMLDivElement>());

  const [aid, setAid] = useState<Aid>({ ghost: false, grid: false, border: false });

  /**
   * Geste 1 — la découpe.
   *
   * Au lancement, l'image apparaît entière dans le cadre, puis s'efface pour
   * laisser voir les pièces déjà dispersées. C'est le moment qui dit ce qui
   * vient de se passer : cette photo-là a été découpée, et voilà les morceaux.
   *
   * Une seule fois, et seulement au tout début : au retour d'une reconnexion
   * en cours de partie, rejouer la découpe ferait croire que tout est à
   * refaire. La condition est donc l'état du jeu au premier rendu — rien de
   * posé, rien de fait — et jamais un changement ultérieur.
   */
  const [showIntro, setShowIntro] = useState(
    () => game.done === 0 && game.pieces.every((piece) => !piece.placed),
  );
  useEffect(() => {
    if (!showIntro) return;
    decoupe();
    const timer = setTimeout(() => setShowIntro(false), 1200);
    return () => clearTimeout(timer);
  }, [showIntro]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      const key = event.key.toLowerCase();
      if (key === 'm') setAid((current) => ({ ...current, ghost: !current.ghost }));
      if (key === 'n') setAid((current) => ({ ...current, grid: !current.grid }));
      if (key === 'b') setAid((current) => ({ ...current, border: !current.border }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const viewRef = useRef(view);

  /**
   * Écrit la vue dans le DOM, sans rendu.
   *
   * Pendant un geste on ne touche qu'à cette ligne ; `commit` remet React au
   * courant une seule fois, à la fin. Les deux chemins écrivent la même chaîne,
   * pour qu'un rendu survenu au milieu d'un geste ne défasse rien.
   */
  const applyView = useCallback(() => {
    const world = worldRef.current;
    if (world === null) return;
    const { x, y, zoom } = viewRef.current;
    world.style.transform = `translate3d(${String(x)}px, ${String(y)}px, 0) scale(${String(zoom)})`;
  }, []);

  const commitView = useCallback(() => {
    setView({ ...viewRef.current });
  }, []);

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

  /**
   * Les doigts posés sur le feutre, dans l'ordre où ils sont arrivés.
   *
   * Déclaré ici parce que la prise d'une pièce le consulte : c'est le registre
   * qui arbitre entre « je saisis » et « je pince », et les deux gestes
   * commencent par le même évènement.
   */
  const touches = useRef(new Map<number, { x: number; y: number }>());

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
    /** Le dégagement au-dessus du doigt, en pixels d'écran. Nul à la souris. */
    lift: number;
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
      // Le deuxième doigt ne saisit pas une deuxième pièce : il pince. On le
      // laisse filer vers la surface, qui tient le registre des doigts.
      if (touches.current.size > 0) return;
      (event.target as Element).setPointerCapture?.(event.pointerId);

      const ids = game.pieces.filter((entry) => entry.group === piece.group).map((entry) => entry.id);
      const lift = event.pointerType === 'touch' ? TOUCH_LIFT_PX : 0;
      const dy = -lift / (frameRef.current.h * viewRef.current.zoom);
      dragState.current = {
        piece: piece.id,
        group: piece.group,
        ids,
        startX: event.clientX,
        startY: event.clientY,
        originX: piece.at.x,
        originY: piece.at.y,
        dx: 0,
        dy,
        lift,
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
        const entry = game.pieces[id];
        // Le dégagement se voit dès la prise, pas au premier millimètre de
        // glissement : sinon la pièce paraît coller puis se décrocher.
        if (entry !== undefined && lift > 0) paint(entry, 0, dy);
      }
    },
    [game.pieces, playerId, paint],
  );

  /**
   * Lâche la pièce là où elle est.
   *
   * Appelé au relâcher du doigt, mais aussi quand un second doigt se pose : on
   * pince alors, et la pièce reste où on l'avait amenée. C'est le compromis le
   * moins mauvais — annuler le déplacement punirait un geste qui n'a rien de
   * fautif, et l'on pince très souvent en gardant un doigt sur une pièce.
   */
  const endDrag = useCallback(() => {
    const state = dragState.current;
    if (state === null) return;
    dragState.current = null;

    for (const id of state.ids) {
      const node = nodes.current.get(id);
      if (node !== undefined) {
        // La valeur que React a posée, et non le vide : une pièce sans
        // `z-index` passait *sous* les pièces posées (z 1) dès qu'on la
        // lâchait sur le cadre sans qu'elle s'aimante.
        node.style.zIndex = '10';
        node.classList.remove('piece--lifted');
      }
    }

    const to = { x: state.originX + state.dx, y: state.originY + state.dy };
    // On pose d'abord chez soi, on prévient ensuite : le geste doit répondre
    // sans attendre le réseau.
    nudge(state.ids, state.dx, state.dy);
    act({ type: 'drop', piece: state.piece, to });
  }, [nudge]);

  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      const state = dragState.current;
      if (state === null) return;
      const zoom = viewRef.current.zoom;
      state.dx = (event.clientX - state.startX) / (frameRef.current.w * zoom);
      state.dy = (event.clientY - state.startY - state.lift) / (frameRef.current.h * zoom);

      for (const id of state.ids) {
        const piece = game.pieces[id];
        if (piece !== undefined) paint(piece, state.dx, state.dy);
      }
      drag(state.piece, state.originX + state.dx, state.originY + state.dy);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [game.pieces, paint, endDrag]);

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

    // Un seul toc, même si trois pièces s'aimantent d'un coup : trois tocs
    // simultanés ne font pas trois fois le son, ils font une saturation.
    toc();
  }, [game.pieces]);

  /* --- Les glissements des autres ---------------------------------------- */

  /** Monte ou repose une pièce tenue par un autre joueur, sans rendu. */
  const soulever = useCallback((id: number, haut: boolean) => {
    const node = nodes.current.get(id);
    if (node === undefined || node.classList.contains('piece--lifted')) return;
    node.classList.toggle('piece--ailleurs', haut);
    node.style.zIndex = haut ? '800' : '10';
  }, []);

  /** Les fantômes reçus depuis la dernière image : `null`, la pièce rentre. */
  const enAttente = useRef(new Map<number, { x: number; y: number } | null>());

  /** Les membres de chaque groupe, calculés une fois par état de la partie. */
  const groupes = useMemo(() => {
    const parGroupe = new Map<number, PieceView[]>();
    for (const piece of game.pieces) {
      const liste = parGroupe.get(piece.group);
      if (liste === undefined) parGroupe.set(piece.group, [piece]);
      else liste.push(piece);
    }
    return parGroupe;
  }, [game.pieces]);

  useEffect(() => {
    /*
     * Les messages `drag` arrivent vingt fois par seconde et par main, sans
     * rapport avec les images de l'écran. On ne note que **les pièces dont le
     * fantôme a changé**, et l'on peint une seule fois par image, la dernière
     * position connue : plusieurs messages entre deux images ne coûtent
     * qu'une écriture, et une main immobile ne coûte rien.
     */
    // Ce qui attend l'image suivante survit à un changement d'état de la
    // partie : l'effet suivant le peint avec les positions à jour.
    const aPeindre = enAttente.current;
    let image = 0;

    const peindre = (): void => {
      image = 0;
      for (const [id, ghost] of aPeindre) {
        const piece = game.pieces[id];
        if (piece === undefined) continue;
        const membres = groupes.get(piece.group) ?? [piece];
        const dx = ghost === null ? 0 : ghost.x - piece.at.x;
        const dy = ghost === null ? 0 : ghost.y - piece.at.y;
        for (const entry of membres) {
          paint(entry, dx, dy);
          // La pièce d'un autre se soulève comme la sienne : ombre longue et
          // au-dessus des autres, sinon elle glisse *sous* les pièces
          // qu'elle traverse et le gant tient du vide.
          soulever(entry.id, ghost !== null);
        }
      }
      aPeindre.clear();
    };

    const unsubscribe = useStore.subscribe((state, previous) => {
      if (state.dragging === previous.dragging) return;
      // Un fantôme qui disparaît remet sa pièce chez elle. Le magasin efface
      // le fantôme au `sync` (store.ts), mais React ne réécrit une position
      // que s'il la croit changée : une pièce relâchée exactement où elle
      // était — bail expiré après une coupure, lâcher refusé — resterait
      // peinte là où le fantôme l'avait laissée. On repeint donc le groupe
      // entier à sa place, et le rendu qui suit affine s'il y a lieu.
      for (const key of Object.keys(previous.dragging)) {
        if (!(key in state.dragging)) aPeindre.set(Number(key), null);
      }
      for (const [key, ghost] of Object.entries(state.dragging)) {
        if (previous.dragging[Number(key)] !== ghost) aPeindre.set(Number(key), ghost);
      }
      if (aPeindre.size > 0 && image === 0) image = requestAnimationFrame(peindre);
    });
    if (aPeindre.size > 0) image = requestAnimationFrame(peindre);
    return () => {
      unsubscribe();
      if (image !== 0) cancelAnimationFrame(image);
    };
  }, [game.pieces, groupes, paint, soulever]);

  /* --- Le plateau : zoom et déplacement ---------------------------------- */

  const panning = useRef<{ x: number; y: number; viewX: number; viewY: number } | null>(null);
  /** Le pincement en cours : écart et milieu de départ, et la vue de départ. */
  const pinching = useRef<{ span: number; midX: number; midY: number; view: View } | null>(null);

  /**
   * Zoome autour d'un point de l'écran plutôt qu'autour du centre.
   *
   * C'est ce qui distingue un zoom qu'on subit d'un zoom qu'on dirige : le
   * pixel sous les doigts — ou sous la souris — ne bouge pas, et l'on agrandit
   * la pièce qu'on regardait, pas celle qui se trouvait au milieu de l'écran.
   */
  const zoomAt = useCallback(
    (factor: number, clientX: number, clientY: number) => {
      const surface = surfaceRef.current;
      if (surface === null) return;
      const box = surface.getBoundingClientRect();
      const current = viewRef.current;
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, current.zoom * factor));
      // Le monde est centré sur la surface : les coordonnées se comptent
      // depuis ce milieu, pas depuis le coin de la fenêtre.
      const px = clientX - (box.left + box.width / 2);
      const py = clientY - (box.top + box.height / 2);
      const ratio = next / current.zoom;
      viewRef.current = {
        zoom: next,
        x: px - (px - current.x) * ratio,
        y: py - (py - current.y) * ratio,
      };
      applyView();
    },
    [applyView],
  );

  const onSurfaceDown = useCallback(
    (event: React.PointerEvent) => {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()];
        if (a === undefined || b === undefined) return;
        // Deux doigts l'emportent sur tout : on pose la pièce en main et l'on
        // pince. Sans cela le pincement ne marchait que sur du feutre nu —
        // c'est-à-dire jamais, puisque le plateau est couvert de pièces.
        endDrag();
        panning.current = null;
        pinching.current = {
          span: Math.hypot(b.x - a.x, b.y - a.y),
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
          view: { ...viewRef.current },
        };
        return;
      }

      // Un doigt sur une pièce la déplace ; le plateau ne bouge pas sous elle.
      if (dragState.current !== null) return;

      panning.current = {
        x: event.clientX,
        y: event.clientY,
        viewX: viewRef.current.x,
        viewY: viewRef.current.y,
      };
    },
    [endDrag],
  );

  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      if (!touches.current.has(event.pointerId)) return;
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (dragState.current !== null) return;

      const pinch = pinching.current;
      if (pinch !== null) {
        const [a, b] = [...touches.current.values()];
        if (a === undefined || b === undefined) return;
        const span = Math.hypot(b.x - a.x, b.y - a.y);
        if (pinch.span < 1) return;
        const surface = surfaceRef.current;
        if (surface === null) return;
        const box = surface.getBoundingClientRect();
        const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinch.view.zoom * (span / pinch.span)));
        const ratio = zoom / pinch.view.zoom;
        // Les deux doigts font tout à la fois : ils écartent *et* ils
        // déplacent. Séparer les deux gestes obligerait à pincer, lâcher, puis
        // faire glisser — trois fois le travail pour une seule intention.
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const px = pinch.midX - (box.left + box.width / 2);
        const py = pinch.midY - (box.top + box.height / 2);
        viewRef.current = {
          zoom,
          x: px - (px - pinch.view.x) * ratio + (midX - pinch.midX),
          y: py - (py - pinch.view.y) * ratio + (midY - pinch.midY),
        };
        applyView();
        return;
      }

      const pan = panning.current;
      if (pan === null) return;
      viewRef.current = {
        ...viewRef.current,
        x: pan.viewX + (event.clientX - pan.x),
        y: pan.viewY + (event.clientY - pan.y),
      };
      applyView();
    };

    const onUp = (event: PointerEvent): void => {
      if (!touches.current.delete(event.pointerId)) return;
      const wasGesturing = panning.current !== null || pinching.current !== null;
      panning.current = null;
      pinching.current = null;
      // Le doigt restant reprend le déplacement là où il est, sans quoi le
      // plateau bondit d'un coup au relâchement du premier.
      const rest = [...touches.current.values()][0];
      if (rest !== undefined && dragState.current === null) {
        panning.current = { x: rest.x, y: rest.y, viewX: viewRef.current.x, viewY: viewRef.current.y };
      } else if (wasGesturing) {
        commitView();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [applyView, commitView]);

  const onWheel = useCallback(
    (event: React.WheelEvent) => {
      zoomAt(event.deltaY > 0 ? 0.9 : 1.1, event.clientX, event.clientY);
      commitView();
    },
    [zoomAt, commitView],
  );

  /** Zoome depuis un bouton, donc depuis le centre de la surface. */
  const zoomBy = useCallback(
    (factor: number) => {
      const surface = surfaceRef.current;
      if (surface === null) return;
      const box = surface.getBoundingClientRect();
      zoomAt(factor, box.left + box.width / 2, box.top + box.height / 2);
      commitView();
    },
    [zoomAt, commitView],
  );

  /**
   * Recentre et ajuste pour que tout le plateau tienne à l'écran.
   *
   * Deux corrections, et la seconde n'est pas cosmétique.
   *
   * **Le cadrage était décentré d'un demi-cadre.** Le plateau va de `-1` à `+2`
   * en unités de cadre : son milieu est à `0,5`, pas à `0`. On laissait la vue
   * à zéro, donc le *coin* du cadre au centre de l'écran, et un quart du
   * plateau hors champ. Invisible sur un grand écran, ruineux sur un
   * téléphone, où c'est justement la moitié droite qui manquait.
   *
   * **Sur un écran étroit, « tout voir » ne se voit pas.** Trois cadres sur
   * 390 px donnent des pièces de vingt-cinq pixels : on les distingue, on ne
   * peut pas les saisir. On cadre donc plus serré et l'on assume qu'une partie
   * des pièces attend hors champ — le bouton ⤢ et le pincement restent là pour
   * prendre du recul. Une pièce qu'on ne peut pas attraper ne sert à rien,
   * même bien visible.
   */
  const fit = useCallback(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;
    const box = surface.getBoundingClientRect();
    // Primitives dans les dépendances, pas `game.grid` : le serveur rend un
    // objet `grid` neuf à chaque `sync`, et le mettre en dépendance
    // relancerait `fit()` — donc réinitialiserait le zoom du joueur — à
    // chaque pièce posée par n'importe qui.
    viewRef.current = computeFitView(
      { width: box.width, height: box.height },
      { width: frameRef.current.w, height: frameRef.current.h },
      { cellW: game.grid.cellW, cellH: game.grid.cellH },
      ZOOM_MIN,
    );
    applyView();
    commitView();
  }, [applyView, commitView, game.grid.cellW, game.grid.cellH]);

  frameRef.current = frame;

  useEffect(() => {
    fit();
  }, [fit, image]);

  // Un rendu déclenché par le serveur au milieu d'un pincement réécrirait la
  // transformation d'après l'état React, resté à la valeur d'avant le geste :
  // le plateau reculerait d'un bond. On remet donc la vue vivante après chaque
  // rendu, ce qui ne coûte qu'une affectation de chaîne.
  useEffect(applyView);

  /* --- Le rendu ----------------------------------------------------------- */

  // Les chemins ne dépendent que des bords : les calculer une fois évite de
  // reconstruire cinq cents chaînes à chaque rendu.
  const paths = useMemo(
    () => new Map(game.pieces.map((piece) => [piece.id, piecePath(piece.edges)])),
    [game.pieces],
  );

  const source = image?.src ?? '';

  /**
   * Geste 8 — la dernière pièce.
   *
   * Quand il n'en reste qu'une, le reste du plateau s'assombrit : le voile
   * passe sous les pièces non posées et par-dessus tout ce qui l'est déjà, si
   * bien que la seule qui compte encore est la seule qui reste claire. Le
   * cadre, lui, s'allume au laiton.
   */
  const remaining = game.total - game.done;

  /**
   * Ramène une pièce (et son groupe) au centre du cadre.
   *
   * Même chemin que le lâcher d'un vrai glissement : on pose d'abord chez soi
   * pour que le geste réponde, on prévient le serveur ensuite. Sans ce second
   * temps, la pièce revenait à sa place au `sync` suivant et les autres
   * joueurs ne la voyaient jamais bouger.
   *
   * Le même chemin jusqu'au bout, donc **la saisie aussi**. Le serveur exige
   * qu'une pièce soit tenue avant d'être lâchée (`requireHold`) : le tiroir
   * lâchait sans saisir, l'action était refusée, et l'appui ne produisait
   * qu'un « Cette pièce n'est pas saisie » pendant que la pièce filait au
   * centre chez soi seulement, avant de revenir au `sync` suivant. Le tiroir
   * est une main, il prend et il pose.
   */
  const bring = useCallback(
    (piece: PieceView) => {
      const dx = 0.5 - piece.at.x;
      const dy = 0.5 - piece.at.y;
      const ids = game.pieces.filter((entry) => entry.group === piece.group).map((entry) => entry.id);
      nudge(ids, dx, dy);
      act({ type: 'grab', piece: piece.id });
      act({ type: 'drop', piece: piece.id, to: { x: piece.at.x + dx, y: piece.at.y + dy } });
    },
    [game.pieces, nudge],
  );

  return (
    <div
      ref={surfaceRef}
      data-testid="board-surface"
      className={`board-surface${remaining === 1 ? ' board-surface--last' : ''}${
        game.pieces.length > 600 ? ' board-surface--dense' : ''
      }`}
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
        {/*
          Le cadre : un margeur d'agrandisseur. Le fond est le papier où l'on
          pose le tirage, quadrillé à la taille d'une pièce ; les quatre lames
          d'aluminium gradué le bordent. Le quadrillage suit la grille réelle,
          si bien qu'il dit combien de pièces tiennent sur une ligne.
        */}
        <div
          ref={frameElementRef}
          className="board-frame"
          style={{
            width: frame.w,
            height: frame.h,
            ['--cw' as string]: `${String(cell.w)}px`,
            ['--ch' as string]: `${String(cell.h)}px`,
          }}
        >
          <span className="lame lame--h lame--haut" aria-hidden="true" />
          <span className="lame lame--h lame--bas" aria-hidden="true" />
          <span className="lame lame--v lame--gauche" aria-hidden="true" />
          <span className="lame lame--v lame--droite" aria-hidden="true" />
        </div>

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

        {/*
          Geste 5 — le halo du voisin.

          Pendant qu'un groupe est en main, sa case d'arrivée respire en laiton.
          On ne cherche plus à se rappeler où allait la pièce qu'on tient : le
          cadre le dit, doucement, sans jamais l'indiquer avant la prise — ce
          serait résoudre le puzzle à la place du joueur.

          Toujours actif, indépendamment de la trame : ce n'est pas une aide
          qu'on allume, c'est le retour d'un geste en cours.
        */}
        <svg
          className="board-halo"
          width={frame.w}
          height={frame.h}
          viewBox={`0 0 ${String(frame.w)} ${String(frame.h)}`}
          aria-hidden="true"
        >
          {game.pieces
            .filter((piece) => piece.heldBy !== null && !piece.placed)
            .map((piece) => (
              <rect
                key={piece.id}
                data-testid={`board-halo-${String(piece.id)}`}
                className="board-halo-cell"
                x={piece.col * cell.w}
                y={piece.row * cell.h}
                width={cell.w}
                height={cell.h}
              />
            ))}
        </svg>

        {game.pieces.map((piece) => {
          const held = piece.heldBy !== null && piece.heldBy !== playerId;
          return (
            <div
              key={piece.id}
              ref={(node) => {
                if (node === null) nodes.current.delete(piece.id);
                else nodes.current.set(piece.id, node);
              }}
              className={`piece${piece.placed ? ' piece--placed' : ' piece--edge'}${held ? ' piece--held' : ''}${
                aid.border && !piece.placed && isBorder(game.grid, piece.col, piece.row)
                  ? ' piece--border-hint'
                  : ''
              }`}
              data-testid={`piece-${String(piece.id)}`}
              style={{
                width: cell.w * BOX,
                height: cell.h * BOX,
                transform: `translate3d(${String(piece.at.x * frame.w - OVER * cell.w)}px, ${String(piece.at.y * frame.h - OVER * cell.h)}px, 0)`,
                zIndex: piece.placed ? 1 : 10,
                ['--held-color' as string]: held ? colorOf(room, piece.heldBy) : 'transparent',
                // La découpe, partagée par la face et par les deux calques
                // de matière (`::before` l'ombre, `::after` la tranche) :
                // trois couches à la forme exacte de la pièce, sans un nœud
                // de plus par pièce.
                ['--clip' as string]: `url(#clip-${String(piece.id)})`,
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

        <Mains room={room} frame={frame} cell={cell} />
      </div>

      {showIntro && source !== '' && (
        <div
          className="board-intro"
          data-testid="board-intro"
          style={{ width: frame.w, height: frame.h }}
        >
          <img src={source} alt="" aria-hidden="true" />
        </div>
      )}

      {/*
        Le tiroir de tri, sous 600 px.
        *
        Sur un téléphone, les pièces non posées sont dispersées hors du cadre,
        à une ou deux largeurs d'écran : on ne peut les atteindre qu'en
        naviguant à l'aveugle, et certaines ne se retrouvent jamais. La bande
        du bas les range toutes, sur une ligne qui défile, et un appui ramène
        celle qu'on veut au centre du cadre.

        Elle **ne pose pas** la pièce : l'aimantation reste au lâcher, et elle
        appartient au serveur. Le tiroir déplace, comme un doigt le ferait.

        L'affichage est purement CSS (`display: none` au-dessus de 600 px) : pas
        de condition JS sur `window.innerWidth`, qui désynchroniserait React du
        navigateur au premier redimensionnement.
      */}
      <div className="board-tray" data-testid="board-tray" aria-label="Pièces non posées">
        {game.pieces
          .filter((piece) => !piece.placed && piece.heldBy === null)
          .slice(0, 24)
          .map((piece) => (
            <button
              key={piece.id}
              type="button"
              className="board-tray-piece"
              style={{
                backgroundImage: source === '' ? undefined : `url(${source})`,
                // Le sprite : l'image entière agrandie au nombre de cases, puis
                // décalée en pourcentage sur la bonne. Une seule image en
                // mémoire, la même que celle des pièces du plateau.
                backgroundSize: `${String(game.grid.cols * 100)}% ${String(game.grid.rows * 100)}%`,
                backgroundPosition: `${String(percentOf(piece.col, game.grid.cols))}% ${String(percentOf(piece.row, game.grid.rows))}%`,
              }}
              onClick={() => bring(piece)}
              aria-label={`Amener la pièce ${String(piece.id + 1)} dans le cadre`}
            />
          ))}
      </div>

      <div className="board-tools">
        {/*
          « M » et « N » ne voulaient rien dire : au doigt, sans survol pour
          révéler le `title`, c'étaient deux lettres. Le pictogramme et le mot
          restent ensemble — le premier se repère, le second se comprend.
        */}
        <button
          type="button"
          className={aid.ghost ? 'on' : ''}
          onClick={() => setAid((current) => ({ ...current, ghost: !current.ghost }))}
          title="Fantôme de l’image sous le cadre — touche M"
        >
          <span aria-hidden="true">🖼</span> Calque
        </button>
        <button
          type="button"
          className={aid.grid ? 'on' : ''}
          onClick={() => setAid((current) => ({ ...current, grid: !current.grid }))}
          title="Trame des emplacements — touche N"
        >
          <span aria-hidden="true">▦</span> Trame
        </button>
        <button
          type="button"
          className={aid.border ? 'on' : ''}
          onClick={() => setAid((current) => ({ ...current, border: !current.border }))}
          title="Éclaire les pièces du contour — touche B"
        >
          <span aria-hidden="true">⬚</span> Bords d’abord
        </button>
        <button type="button" onClick={fit} title="Tout voir">
          ⤢
        </button>
        <button type="button" onClick={() => zoomBy(1.25)} title="Agrandir">
          +
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.25)} title="Réduire">
          −
        </button>
        <ChoixRendu />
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

/**
 * La position d'une case dans un fond `background-position` en pourcentage.
 *
 * Le pourcentage y désigne l'alignement, pas un décalage : zéro cale à gauche,
 * cent cale à droite. Une grille d'une seule colonne n'a donc rien à aligner.
 */
function percentOf(index: number, count: number): number {
  return count <= 1 ? 0 : (index / (count - 1)) * 100;
}
