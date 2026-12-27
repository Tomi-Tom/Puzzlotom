/**
 * La table au téléphone : le cadre occupe l'écran, les pièces sont au pouce.
 *
 * Sur un PC, on étale tout et l'on cherche des yeux. Un téléphone n'a pas
 * cette place : ici le verre ne montre que le cadre, à toute la largeur, et
 * les pièces attendent dans une réserve qui défile sous le pouce.
 *
 * **Le geste du jeu : tirer une pièce de la réserve vers le cadre.** Elle se
 * dégage au-dessus du doigt, la case visée s'éclaire, et si les cases sont
 * trop petites pour un doigt, l'agrandisseur descend tout seul : on s'arrête
 * au-dessus d'une zone, elle grossit sous la pièce, on pose, et le cadre
 * reprend sa taille. Ni pincement, ni loupe à aller chercher.
 *
 * L'équivalent sans glisser : toucher une pièce, puis toucher sa place.
 *
 * Rien ici ne change les règles : on saisit et l'on lâche par les mêmes
 * messages que le PC, et c'est toujours le serveur qui aimante. La main du
 * téléphone vise seulement la case la plus proche, parce qu'un doigt n'a pas
 * la précision d'une souris.
 *
 * Comme sur le plateau du PC, un glissement ne passe jamais par React : une
 * boucle d'animation écrit les transformations tant que la main est fermée.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react';

import type { GameView, PieceView, Point, RoomView } from '@puzzlotom/engine';
import { BoutonSon, LienArcade } from '@tombp/arcade';

import { decoupe, prise as sonPrise, toc } from '../audio/bruitages.js';
import { Mains } from '../components/Mains.js';
import { act, drag } from '../lib/actions.js';
import { useQualite } from '../lib/qualite/index.js';
import { OVER, piecePath } from '../lib/shape.js';
import { useStore } from '../lib/store.js';
import { Carnet } from './Carnet.js';
import { vibrer, type Poche } from './ecran.js';
import { useRetour } from './Feuille.js';
import { Icone } from './Icone.js';
import { contour, Morceau } from './Morceau.js';
import { teintesDe, useAdresse } from './photo.js';
import {
  aCote,
  approcher,
  borner,
  cadrer,
  caseVisee,
  dansLeCadre,
  lesBlocs,
  ranger,
  type Bloc,
  type Taille,
  type Tri,
  type Vue,
} from './pose.js';
import { PAS, Reserve } from './Reserve.js';
import { Tirees } from './Tirees.js';

/** La largeur du cadre dans son propre repère, la même que sur le PC. */
const CADRE_PX = 620;
/** Une case confortable au doigt. En dessous des trois quarts, on approche. */
const CASE_CONFORT = 58;
const ZOOM_MAX = 4;
/** Immobile depuis ce temps-là au-dessus du cadre : l'agrandisseur descend. */
const PAUSE_MS = 150;
const APPROCHE_MS = 240;

const TRIS: Array<{ id: Tri; nom: string }> = [
  { id: 'vrac', nom: 'En vrac' },
  { id: 'bords', nom: 'Bords' },
  { id: 'teintes', nom: 'Teintes' },
];

interface Main {
  bloc: Bloc;
  origine: 'reserve' | 'verre';
  pointeur: number;
  fx: number;
  fy: number;
  /** Décalage du centre de la pièce par rapport au doigt : actuel et voulu. */
  ox: number;
  oy: number;
  cx: number;
  cy: number;
  zoom: number;
  /** Le verre, en pixels d'écran, relevé à la prise : il ne bouge pas. */
  verre: DOMRect;
  /** Dernier point où le doigt s'est arrêté. */
  rx: number;
  ry: number;
  repos: number;
  approche: { de: number; vers: number; t0: number } | null;
  dernierEnvoi: number;
}

/** Une pièce lâchée ici, tant que le serveur n'a pas répondu. */
interface Lachee {
  x: number;
  y: number;
  de: Point;
}

export function TablePoche({
  room,
  game,
  poche,
}: {
  room: RoomView;
  game: GameView;
  poche: Exclude<Poche, 'non'>;
}): JSX.Element {
  const image = useStore((state) => state.image);
  const playerId = useStore((state) => state.playerId);
  const connecte = useStore((state) => state.connected);
  const pushNotice = useStore((state) => state.pushNotice);
  const { mouvement } = useQualite();
  const calme = mouvement === 'reduit';
  const couche = poche === 'couche';

  const [tri, setTri] = useState<Tri>('vrac');
  const [calque, setCalque] = useState(false);
  const [trame, setTrame] = useState(false);
  const [carnet, setCarnet] = useState(false);
  const [etalee, setEtalee] = useState(false);
  const [photo, setPhoto] = useState(false);
  const photoOuverte = useRef(0);
  const [choisie, setChoisie] = useState<number | null>(null);
  const [enMain, setEnMain] = useState<{ bloc: Bloc; origine: Main['origine'] } | null>(null);
  const [lachees, setLachees] = useState<ReadonlyMap<number, Lachee>>(new Map());
  /** Les pièces que ce joueur a laissées sur le verre, hors du cadre. */
  const [surVerre, setSurVerre] = useState<ReadonlySet<number>>(new Set());

  const { grid } = game;
  const ratio = image === null ? 1.5 : image.naturalWidth / image.naturalHeight;
  const cadre = useMemo<Taille>(() => ({ w: CADRE_PX, h: CADRE_PX / ratio }), [ratio]);
  const cell = useMemo<Taille>(
    () => ({ w: cadre.w * grid.cellW, h: cadre.h * grid.cellH }),
    [cadre, grid.cellW, grid.cellH],
  );
  const plusGrande = Math.max(cell.w, cell.h);
  const adresse = useAdresse(image);

  /* --- Quoi montrer où ----------------------------------------------------- */

  const ou = useCallback(
    (piece: PieceView): Point => lachees.get(piece.id) ?? piece.at,
    [lachees],
  );
  const blocs = useMemo(() => lesBlocs(game.pieces), [game.pieces]);
  const teintes = useMemo(
    () => (image === null || tri !== 'teintes' ? null : teintesDe(image, grid)),
    // La grille est un objet neuf à chaque message : on ne lit que ses comptes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [image, tri, grid.cols, grid.rows],
  );
  const tenuAilleurs = (bloc: Bloc): boolean =>
    bloc.ancre.heldBy !== null && bloc.ancre.heldBy !== playerId;
  const auVerre = (bloc: Bloc): boolean =>
    dansLeCadre(bloc, grid, ou) || bloc.pieces.some((piece) => surVerre.has(piece.id));

  const cleMain = enMain?.bloc.cle ?? null;
  const dessus: Bloc[] = [];
  const attente: Bloc[] = [];
  const ailleurs: Bloc[] = [];
  for (const bloc of blocs) {
    if (bloc.cle === cleMain) {
      // La place de la pièce tirée reste vide dans la réserve : la bande ne
      // se referme pas sous le doigt, et l'on sait d'où elle vient.
      if (enMain?.origine === 'reserve') attente.push(bloc);
    } else if (tenuAilleurs(bloc)) ailleurs.push(bloc);
    else if (auVerre(bloc)) dessus.push(bloc);
    else attente.push(bloc);
  }
  const reserve = ranger(attente, tri, grid, teintes);
  const blocChoisi = choisie === null ? null : (blocs.find((bloc) => bloc.cle === choisie) ?? null);
  const montre = enMain?.bloc ?? blocChoisi;

  /* --- La vue -------------------------------------------------------------- */

  const racine = useRef<HTMLDivElement>(null);
  const verreRef = useRef<HTMLDivElement>(null);
  const mondeRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const viseeRef = useRef<HTMLDivElement>(null);
  const vue = useRef<Vue>({ zoom: 0.5, x: 0, y: 0 });
  /** La vue que le joueur a choisie : l'agrandisseur y revient toujours. */
  const base = useRef<Vue>({ zoom: 0.5, x: 0, y: 0 });
  const verre = useRef<Taille>({ w: 0, h: 0 });
  const [pres, setPres] = useState(false);
  const glisse = useRef(0);

  const ecrire = useCallback(() => {
    const monde = mondeRef.current;
    if (monde === null) return;
    const { x, y, zoom } = vue.current;
    monde.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`;
  }, []);

  const arreter = useCallback(() => {
    cancelAnimationFrame(glisse.current);
    glisse.current = 0;
  }, []);

  /** Amène la vue ailleurs, en douceur. */
  const aller = useCallback(
    (cible: Vue, duree = 260, attendre = 0) => {
      arreter();
      const de = { ...vue.current };
      const t0 = performance.now() + attendre;
      mondeRef.current?.classList.add('monde--bouge');
      const pas = (t: number): void => {
        const p = calme ? (t >= t0 ? 1 : 0) : Math.min(1, Math.max(0, (t - t0) / duree));
        const e = 1 - (1 - p) ** 3;
        vue.current = {
          zoom: de.zoom + (cible.zoom - de.zoom) * e,
          x: de.x + (cible.x - de.x) * e,
          y: de.y + (cible.y - de.y) * e,
        };
        ecrire();
        if (p < 1) glisse.current = requestAnimationFrame(pas);
        else {
          glisse.current = 0;
          mondeRef.current?.classList.remove('monde--bouge');
        }
      };
      glisse.current = requestAnimationFrame(pas);
    },
    [arreter, calme, ecrire],
  );

  const toutVoir = useCallback((): Vue => cadrer(verre.current, cadre), [cadre]);

  const retenir = useCallback(
    (nouvelle: Vue) => {
      base.current = nouvelle;
      setPres(nouvelle.zoom > toutVoir().zoom * 1.12);
    },
    [toutVoir],
  );

  useLayoutEffect(() => {
    const noeud = verreRef.current;
    if (noeud === null) return;
    const mesurer = (): void => {
      const w = noeud.clientWidth;
      const h = noeud.clientHeight;
      if (w === verre.current.w && h === verre.current.h) return;
      verre.current = { w, h };
      arreter();
      vue.current = toutVoir();
      retenir(vue.current);
      ecrire();
    };
    verre.current = { w: 0, h: 0 };
    mesurer();
    if (typeof ResizeObserver === 'undefined') return;
    const veille = new ResizeObserver(mesurer);
    veille.observe(noeud);
    return () => veille.disconnect();
  }, [toutVoir, retenir, ecrire, arreter]);

  useEffect(() => arreter, [arreter]);

  /** La loupe : tout le cadre, ou des cases à la taille du doigt. */
  const basculer = useCallback(
    (px?: number, py?: number) => {
      const tout = toutVoir();
      const loin = base.current.zoom <= tout.zoom * 1.12;
      const cible = loin
        ? borner(
            approcher(
              vue.current,
              Math.min(ZOOM_MAX, Math.max(CASE_CONFORT / plusGrande, tout.zoom * 1.9)),
              px ?? verre.current.w / 2,
              py ?? verre.current.h / 2,
            ),
            verre.current,
            cadre,
          )
        : tout;
      retenir(cible);
      aller(cible);
    },
    [aller, cadre, plusGrande, retenir, toutVoir],
  );

  const zoomer = useCallback(
    (facteur: number) => {
      const zoom = Math.min(ZOOM_MAX, Math.max(toutVoir().zoom * 0.8, base.current.zoom * facteur));
      const cible = borner(
        approcher(base.current, zoom, verre.current.w / 2, verre.current.h / 2),
        verre.current,
        cadre,
      );
      retenir(cible);
      aller(cible, 180);
    },
    [aller, cadre, retenir, toutVoir],
  );

  /* --- Poser --------------------------------------------------------------- */

  /** Les places déjà prises, pour ne pas empiler deux pièces sur une case. */
  const occupee = useCallback(
    (col: number, row: number): boolean => game.pieces[row * grid.cols + col]?.placed === true,
    [game.pieces, grid.cols],
  );

  /** Le coin de la pièce repère quand le centre du bloc est à ce point. */
  const coinDe = useCallback(
    (bloc: Bloc, centre: Point): Point => ({
      x: centre.x - (bloc.col + bloc.cols / 2 - bloc.ancre.col) * grid.cellW,
      y: centre.y - (bloc.row + bloc.rows / 2 - bloc.ancre.row) * grid.cellH,
    }),
    [grid.cellW, grid.cellH],
  );

  const viser = useCallback(
    (bloc: Bloc, centre: Point): { col: number; row: number } | null => {
      const coin = coinDe(bloc, centre);
      return caseVisee({ x: coin.x + grid.cellW / 2, y: coin.y + grid.cellH / 2 }, grid);
    },
    [coinDe, grid],
  );

  const envoyer = useCallback((bloc: Bloc, to: Point) => {
    // Reprendre avant de lâcher ne coûte rien, et rend la main à qui a tenu
    // sa pièce plus longtemps que le bail du serveur.
    act({ type: 'grab', piece: bloc.ancre.id });
    act({ type: 'drop', piece: bloc.ancre.id, to });
    setLachees((avant) => {
      const suite = new Map(avant);
      for (const piece of bloc.pieces) {
        suite.set(piece.id, {
          x: to.x + (piece.col - bloc.ancre.col) * (1 / grid.cols),
          y: to.y + (piece.row - bloc.ancre.row) * (1 / grid.rows),
          de: piece.at,
        });
      }
      return suite;
    });
  }, [grid.cols, grid.rows]);

  /**
   * Pose un bloc dont le centre est à ce point du cadre.
   *
   * Rend `false` quand la place est prise : la pièce repart d'où elle venait.
   */
  const poser = useCallback(
    (bloc: Bloc, centre: Point): boolean => {
      const visee = viser(bloc, centre);
      if (visee === null) {
        setSurVerre((avant) => new Set([...avant, ...bloc.pieces.map((piece) => piece.id)]));
        envoyer(bloc, coinDe(bloc, centre));
        return true;
      }
      if (bloc.pieces.length === 1 && occupee(visee.col, visee.row)) return false;
      envoyer(bloc, { x: visee.col * grid.cellW, y: visee.row * grid.cellH });
      return true;
    },
    [coinDe, envoyer, grid.cellW, grid.cellH, occupee, viser],
  );

  // Le serveur a répondu : sa vérité remplace la nôtre.
  useEffect(() => {
    setLachees((avant) => {
      if (avant.size === 0) return avant;
      const suite = new Map(avant);
      for (const [id, lachee] of avant) {
        const piece = game.pieces[id];
        const change = piece !== undefined && (piece.at.x !== lachee.de.x || piece.at.y !== lachee.de.y);
        const autre = piece?.heldBy != null && piece.heldBy !== playerId;
        if (piece === undefined || piece.placed || autre || (piece.heldBy === null && change)) suite.delete(id);
      }
      return suite.size === avant.size ? avant : suite;
    });
  }, [game.pieces, playerId]);
  useEffect(() => {
    if (lachees.size === 0) return;
    const minuteur = window.setTimeout(() => setLachees(new Map()), 2500);
    return () => window.clearTimeout(minuteur);
  }, [lachees]);

  /* --- La main ------------------------------------------------------------- */

  const main = useRef<Main | null>(null);
  const boucle = useRef(0);

  const centreMonde = (m: Main): Point => ({
    x: (m.fx + m.ox - m.verre.left - vue.current.x) / (vue.current.zoom * cadre.w),
    y: (m.fy + m.oy - m.verre.top - vue.current.y) / (vue.current.zoom * cadre.h),
  });
  const auDessusDuVerre = (m: Main): boolean => {
    const x = m.fx + m.ox;
    const y = m.fy + m.oy;
    return x > m.verre.left && x < m.verre.right - (couche ? 6 : 0) && y > m.verre.top - 30 && y < m.verre.bottom - (couche ? 0 : 6);
  };

  const image_ = useRef<(t: number) => void>(() => undefined);
  image_.current = (t) => {
    const m = main.current;
    const noeud = mainRef.current;
    if (m === null) return;
    const px = m.fx + m.ox - m.verre.left;
    const py = m.fy + m.oy - m.verre.top;
    const survole = auDessusDuVerre(m);
    const centre = centreMonde(m);
    const dansCadre = survole && centre.x > 0 && centre.x < 1 && centre.y > 0 && centre.y < 1;

    // L'agrandisseur : une pause au-dessus du cadre, et il descend.
    const confort = CASE_CONFORT / plusGrande;
    if (
      m.approche === null &&
      dansCadre &&
      vue.current.zoom < confort * 0.75 &&
      t - m.repos > PAUSE_MS
    ) {
      m.approche = { de: vue.current.zoom, vers: Math.min(ZOOM_MAX, confort), t0: t };
      setPres(true);
      vibrer(6);
    }
    if (m.approche !== null && vue.current.zoom < m.approche.vers) {
      const p = calme ? 1 : Math.min(1, (t - m.approche.t0) / APPROCHE_MS);
      const e = p * p * (3 - 2 * p);
      const zoom = p >= 1 ? m.approche.vers : m.approche.de + (m.approche.vers - m.approche.de) * e;
      vue.current = approcher(vue.current, zoom, px, py);
      ecrire();
    } else if (survole) {
      // Près du bord, le cadre vient à la pièce.
      const bord = 46;
      const { w, h } = verre.current;
      const pousser = (pos: number, taille: number, place: number, debut: number): number => {
        if (taille <= place) return 0;
        if (pos < bord && debut < 24) return Math.min(24 - debut, ((bord - pos) / bord) * 9);
        if (pos > place - bord && debut + taille > place - 24)
          return -Math.min(debut + taille - place + 24, ((pos - place + bord) / bord) * 9);
        return 0;
      };
      const dx = pousser(px, cadre.w * vue.current.zoom, w, vue.current.x);
      const dy = pousser(py, cadre.h * vue.current.zoom, h, vue.current.y);
      if (dx !== 0 || dy !== 0) {
        vue.current = { ...vue.current, x: vue.current.x + dx, y: vue.current.y + dy };
        ecrire();
      }
    }

    // La pièce se dégage du doigt et prend l'échelle du cadre.
    const vers = Math.max(vue.current.zoom, Math.min(0.9 * confort, vue.current.zoom * 1.7));
    const k = calme ? 1 : 0.3;
    m.ox += (m.cx - m.ox) * k;
    m.oy += (m.cy - m.oy) * k;
    m.zoom += (vers - m.zoom) * k;
    if (noeud !== null) {
      const x = m.fx + m.ox - (m.bloc.cols * cell.w * m.zoom) / 2;
      const y = m.fy + m.oy - (m.bloc.rows * cell.h * m.zoom) / 2;
      noeud.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${m.zoom.toFixed(4)})`;
      noeud.style.visibility = 'visible';
    }

    // La case visée.
    const visee = survole ? viser(m.bloc, centreMonde(m)) : null;
    const cible = viseeRef.current;
    if (cible !== null) {
      if (visee === null) cible.style.opacity = '0';
      else {
        const col = visee.col + m.bloc.col - m.bloc.ancre.col;
        const row = visee.row + m.bloc.row - m.bloc.ancre.row;
        cible.style.opacity = '1';
        cible.style.transform = `translate(${String(col * cell.w)}px, ${String(row * cell.h)}px)`;
        cible.classList.toggle(
          'visee--prise',
          m.bloc.pieces.length === 1 && occupee(visee.col, visee.row),
        );
      }
    }

    if (survole && t - m.dernierEnvoi > 50) {
      m.dernierEnvoi = t;
      const coin = coinDe(m.bloc, centreMonde(m));
      drag(m.bloc.ancre.id, coin.x, coin.y);
    }
    boucle.current = requestAnimationFrame((suivant) => image_.current(suivant));
  };

  const prendre = useCallback(
    (bloc: Bloc, origine: Main['origine'], pointeur: number, x: number, y: number) => {
      const noeud = verreRef.current;
      if (noeud === null || main.current !== null || !useStore.getState().connected) return;
      arreter();
      const boite = noeud.getBoundingClientRect();
      const pris = Math.max(vue.current.zoom, Math.min(CASE_CONFORT / plusGrande, vue.current.zoom * 1.7));
      // Assez haut pour que la pulpe ne la cache pas, sans qu'elle s'échappe.
      const degagement = 26 + Math.min(90, (bloc.rows * cell.h * pris) / 2);
      main.current = {
        bloc,
        origine,
        pointeur,
        fx: x,
        fy: y,
        ox: 0,
        oy: 0,
        cx: couche ? -degagement * 0.75 : 0,
        cy: couche ? -degagement * 0.6 : -degagement,
        zoom: origine === 'verre' ? vue.current.zoom : 0.8 * pris,
        verre: boite,
        rx: x,
        ry: y,
        repos: performance.now(),
        approche: null,
        dernierEnvoi: 0,
      };
      if (origine === 'verre') {
        // La pièce part de là où elle est, puis monte au-dessus du doigt.
        const at = ou(bloc.ancre);
        const zx = (at.x + (bloc.col + bloc.cols / 2 - bloc.ancre.col) * grid.cellW) * cadre.w;
        const zy = (at.y + (bloc.row + bloc.rows / 2 - bloc.ancre.row) * grid.cellH) * cadre.h;
        main.current.ox = boite.left + vue.current.x + zx * vue.current.zoom - x;
        main.current.oy = boite.top + vue.current.y + zy * vue.current.zoom - y;
      }
      setChoisie(null);
      setEnMain({ bloc, origine });
      act({ type: 'grab', piece: bloc.ancre.id });
      vibrer(9);
      sonPrise();
      mondeRef.current?.classList.add('monde--bouge');
      cancelAnimationFrame(boucle.current);
      boucle.current = requestAnimationFrame((t) => image_.current(t));
    },
    [arreter, cadre, cell.h, couche, grid.cellW, grid.cellH, ou, plusGrande],
  );

  const ouvrirLaMain = useRef<(annule: boolean) => void>(() => undefined);
  ouvrirLaMain.current = (annule) => {
    const m = main.current;
    if (m === null) return;
    main.current = null;
    cancelAnimationFrame(boucle.current);
    if (viseeRef.current !== null) viseeRef.current.style.opacity = '0';
    setEnMain(null);
    const ids = m.bloc.pieces.map((piece) => piece.id);
    if (annule) act({ type: 'release', piece: m.bloc.ancre.id });
    else if (auDessusDuVerre(m)) {
      if (!poser(m.bloc, centreMonde(m))) {
        act({ type: 'release', piece: m.bloc.ancre.id });
        vibrer([18, 40, 18]);
      }
    } else if (m.origine === 'verre') {
      // Rendue à la réserve : pour les autres, elle est mise à côté du cadre.
      setSurVerre((avant) => new Set([...avant].filter((id) => !ids.includes(id))));
      envoyer(m.bloc, aCote(grid, m.bloc.ancre.id));
    } else act({ type: 'release', piece: m.bloc.ancre.id });

    // On laisse voir la pièce se poser, puis le cadre reprend sa taille.
    if (m.approche !== null || vue.current.zoom !== base.current.zoom) aller(base.current, 300, 340);
    else {
      base.current = { ...vue.current };
      mondeRef.current?.classList.remove('monde--bouge');
    }
    setPres(base.current.zoom > toutVoir().zoom * 1.12);
  };

  useEffect(() => {
    const bouger = (event: PointerEvent): void => {
      const m = main.current;
      if (m === null || event.pointerId !== m.pointeur) return;
      m.fx = event.clientX;
      m.fy = event.clientY;
      if (Math.hypot(m.fx - m.rx, m.fy - m.ry) > 11) {
        m.rx = m.fx;
        m.ry = m.fy;
        m.repos = performance.now();
      }
    };
    const lever = (event: PointerEvent): void => {
      if (main.current?.pointeur === event.pointerId) ouvrirLaMain.current(event.type === 'pointercancel');
    };
    window.addEventListener('pointermove', bouger);
    window.addEventListener('pointerup', lever);
    window.addEventListener('pointercancel', lever);
    return () => {
      window.removeEventListener('pointermove', bouger);
      window.removeEventListener('pointerup', lever);
      window.removeEventListener('pointercancel', lever);
      cancelAnimationFrame(boucle.current);
    };
  }, []);

  // Coupure, ou quelqu'un l'a prise dans le même dixième de seconde.
  useEffect(() => {
    const m = main.current;
    if (m === null) return;
    const piece = game.pieces[m.bloc.ancre.id];
    const perdue = piece === undefined || piece.placed || (piece.heldBy !== null && piece.heldBy !== playerId);
    if (perdue || !connecte) ouvrirLaMain.current(true);
  }, [game.pieces, playerId, connecte]);

  /* --- Les doigts sur le verre --------------------------------------------- */

  const doigts = useRef(new Map<number, { x: number; y: number }>());
  const geste = useRef<{
    x: number;
    y: number;
    t: number;
    vue: Vue;
    bouge: boolean;
    pince: { ecart: number; mx: number; my: number } | null;
    bloc: Bloc | null;
  } | null>(null);
  const dernierTap = useRef({ t: 0, x: 0, y: 0 });

  const versCadre = (x: number, y: number): Point => {
    const boite = verreRef.current?.getBoundingClientRect();
    return {
      x: (x - (boite?.left ?? 0) - vue.current.x) / (vue.current.zoom * cadre.w),
      y: (y - (boite?.top ?? 0) - vue.current.y) / (vue.current.zoom * cadre.h),
    };
  };

  /** La pièce libre la plus proche du doigt, dans un rayon d'une pulpe. */
  const blocSous = (x: number, y: number): Bloc | null => {
    const p = versCadre(x, y);
    const zoom = vue.current.zoom;
    let mieux: Bloc | null = null;
    let distance = Math.max(26, plusGrande * zoom * 0.62);
    for (const bloc of dessus) {
      for (const piece of bloc.pieces) {
        const at = ou(piece);
        const d = Math.hypot(
          (at.x + grid.cellW / 2 - p.x) * cadre.w * zoom,
          (at.y + grid.cellH / 2 - p.y) * cadre.h * zoom,
        );
        if (d < distance) {
          distance = d;
          mieux = bloc;
        }
      }
    }
    return mieux;
  };

  const auDoigt = (event: React.PointerEvent): void => {
    if ((event.target as Element).closest('button') !== null) return;
    if (main.current !== null) return;
    arreter();
    doigts.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const poses = [...doigts.current.values()];
    const [a, b] = poses;
    geste.current = {
      x: event.clientX,
      y: event.clientY,
      t: performance.now(),
      vue: { ...vue.current },
      bouge: poses.length > 1,
      pince:
        a !== undefined && b !== undefined
          ? { ecart: Math.hypot(b.x - a.x, b.y - a.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
          : null,
      bloc: poses.length === 1 ? blocSous(event.clientX, event.clientY) : null,
    };
  };

  const surVerreBouge = useRef<(event: PointerEvent) => void>(() => undefined);
  surVerreBouge.current = (event) => {
    if (!doigts.current.has(event.pointerId)) return;
    doigts.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = geste.current;
    if (g === null || main.current !== null) return;
    if (g.pince !== null) {
      const [a, b] = [...doigts.current.values()];
      const boite = verreRef.current?.getBoundingClientRect();
      if (a === undefined || b === undefined || boite === undefined || g.pince.ecart < 1) return;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const zoom = Math.min(
        ZOOM_MAX,
        Math.max(toutVoir().zoom * 0.8, (g.vue.zoom * Math.hypot(b.x - a.x, b.y - a.y)) / g.pince.ecart),
      );
      const v = approcher(g.vue, zoom, g.pince.mx - boite.left, g.pince.my - boite.top);
      vue.current = borner(
        { zoom, x: v.x + mx - g.pince.mx, y: v.y + my - g.pince.my },
        verre.current,
        cadre,
      );
      mondeRef.current?.classList.add('monde--bouge');
      ecrire();
      return;
    }
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.bouge && Math.hypot(dx, dy) < 8) return;
    if (!g.bouge && g.bloc !== null) {
      doigts.current.clear();
      geste.current = null;
      prendre(g.bloc, 'verre', event.pointerId, event.clientX, event.clientY);
      return;
    }
    g.bouge = true;
    vue.current = borner({ ...g.vue, x: g.vue.x + dx, y: g.vue.y + dy }, verre.current, cadre);
    mondeRef.current?.classList.add('monde--bouge');
    ecrire();
  };

  const surVerreLeve = useRef<(event: PointerEvent) => void>(() => undefined);
  surVerreLeve.current = (event) => {
    if (!doigts.current.delete(event.pointerId)) return;
    const g = geste.current;
    if (g === null) return;
    const reste = [...doigts.current.values()][0];
    if (reste !== undefined) {
      // Le doigt qui reste reprend le déplacement où il est, sans bond.
      geste.current = { ...g, x: reste.x, y: reste.y, vue: { ...vue.current }, pince: null, bouge: true, bloc: null };
      return;
    }
    geste.current = null;
    mondeRef.current?.classList.remove('monde--bouge');
    if (g.bouge) {
      retenir({ ...vue.current });
      return;
    }
    if (event.type === 'pointercancel') return;

    // Un toucher simple.
    const boite = verreRef.current?.getBoundingClientRect();
    const px = event.clientX - (boite?.left ?? 0);
    const py = event.clientY - (boite?.top ?? 0);
    if (blocChoisi !== null) {
      const petite = plusGrande * vue.current.zoom < 32;
      if (petite) {
        // Trop petit pour viser d'un toucher : on approche d'abord.
        const cible = borner(approcher(vue.current, CASE_CONFORT / plusGrande, px, py), verre.current, cadre);
        retenir(cible);
        aller(cible);
        return;
      }
      if (!connecte) return;
      if (poser(blocChoisi, versCadre(event.clientX, event.clientY))) setChoisie(null);
      else {
        vibrer([18, 40, 18]);
        pushNotice('Cette place est déjà prise.');
      }
      return;
    }
    if (g.bloc !== null) {
      setChoisie(g.bloc.cle);
      vibrer(9);
      return;
    }
    const avant = dernierTap.current;
    const t = performance.now();
    if (t - avant.t < 320 && Math.hypot(avant.x - px, avant.y - py) < 32) {
      dernierTap.current = { t: 0, x: 0, y: 0 };
      basculer(px, py);
    } else dernierTap.current = { t, x: px, y: py };
  };

  useEffect(() => {
    const bouger = (event: PointerEvent): void => surVerreBouge.current(event);
    const lever = (event: PointerEvent): void => surVerreLeve.current(event);
    window.addEventListener('pointermove', bouger);
    window.addEventListener('pointerup', lever);
    window.addEventListener('pointercancel', lever);
    return () => {
      window.removeEventListener('pointermove', bouger);
      window.removeEventListener('pointerup', lever);
      window.removeEventListener('pointercancel', lever);
    };
  }, []);

  /* --- Les moments --------------------------------------------------------- */

  const [decoupee, setDecoupee] = useState(() => game.done > 0);
  useEffect(() => {
    if (decoupee) return;
    decoupe();
    const minuteur = window.setTimeout(() => setDecoupee(true), 1200);
    return () => window.clearTimeout(minuteur);
  }, [decoupee]);

  // Ce qui vient de se poser : un éclat sur la pièce, un toc, une secousse.
  const posees = useRef<Set<number> | null>(null);
  const [eclats, setEclats] = useState<PieceView[]>([]);
  const groupesAvant = useRef(0);
  useEffect(() => {
    const maintenant = new Set(game.pieces.filter((piece) => piece.placed).map((piece) => piece.id));
    const avant = posees.current;
    posees.current = maintenant;
    const morceaux = new Set(game.pieces.map((piece) => piece.group)).size;
    const assemble = groupesAvant.current > morceaux;
    groupesAvant.current = morceaux;
    if (avant === null) return;
    const neuves = game.pieces.filter((piece) => piece.placed && !avant.has(piece.id));
    if (neuves.length === 0) {
      if (assemble) {
        toc();
        vibrer(14);
      }
      return;
    }
    toc();
    vibrer([14, 26, 22]);
    setEclats(neuves.slice(0, 60));
    const minuteur = window.setTimeout(() => setEclats([]), 520);
    return () => window.clearTimeout(minuteur);
  }, [game.pieces]);

  // La pièce choisie a été posée ou prise par un autre : on ouvre la main.
  useEffect(() => {
    if (choisie === null) return;
    const bloc = blocs.find((entree) => entree.cle === choisie);
    if (bloc === undefined || (bloc.ancre.heldBy !== null && bloc.ancre.heldBy !== playerId)) setChoisie(null);
  }, [blocs, choisie, playerId]);

  useRetour(etalee, () => setEtalee(false));
  useRetour(photo, () => setPhoto(false));

  /* --- La place de chacun --------------------------------------------------- */

  // Combien de rangées de pièces : le cadre est servi d'abord, et le compte ne
  // change plus ensuite. Rien ne se déplace sous l'œil pendant la partie.
  const [ecran, setEcran] = useState({ w: 390, h: 700 });
  useLayoutEffect(() => {
    const mesurer = (): void =>
      setEcran({ w: racine.current?.clientWidth ?? 390, h: racine.current?.clientHeight ?? 700 });
    mesurer();
    window.addEventListener('resize', mesurer);
    return () => window.removeEventListener('resize', mesurer);
  }, []);
  const lignes = useMemo(() => {
    if (couche) return ecran.w >= 740 ? 3 : 2;
    const cadreH = Math.min(ecran.h * 0.62, (ecran.w - 28) / ratio) + 60;
    const reste = ecran.h - 56 - 60 - cadreH;
    const utiles = Math.ceil(game.total / 4);
    return Math.max(1, Math.min(3, utiles, Math.floor(reste / PAS)));
  }, [couche, ecran, ratio, game.total]);
  const colonnes = Math.max(3, Math.floor((ecran.w - 20) / PAS));

  const toucher = (bloc: Bloc): void => {
    setEtalee(false);
    setChoisie((avant) => (avant === bloc.cle ? null : bloc.cle));
    vibrer(9);
    sonPrise();
  };

  const suivant = TRIS[(TRIS.findIndex((entree) => entree.id === tri) + 1) % TRIS.length] ?? TRIS[0]!;
  const caseChoisiePetite = blocChoisi !== null && !pres && plusGrande * base.current.zoom < 32;
  const joueurs = room.players;
  return (
    <div
      ref={racine}
      className={`tp tp--${poche}${connecte ? '' : ' tp--coupee'}`}
      style={{
        ['--photo' as string]: adresse === '' ? 'none' : `url("${adresse}")`,
        ['--fw' as string]: `${String(cadre.w)}px`,
        ['--fh' as string]: `${String(cadre.h)}px`,
        ['--lignes' as string]: lignes,
        ['--pas' as string]: `${String(PAS)}px`,
      }}
    >
      <header className="tp-barre">
        <LienArcade id="TBP-008" />
        <div className="tp-led" role="group" aria-label="Avancement">
          <span
            className="tp-led-fond"
            style={{ transform: `scaleX(${String(game.total === 0 ? 0 : game.done / game.total)})` }}
          />
          <b className="progress-text">
            {game.done} / {game.total}
          </b>
          <Temps depuis={game.startedAt} jusqua={game.finishedAt} />
        </div>
        {joueurs.length > 1 && (
          <ul className="tp-qui" aria-label="À la table">
            {joueurs.map((joueur) => (
              <li
                key={joueur.id}
                style={{ ['--c' as string]: joueur.color }}
                className={joueur.connected ? '' : 'absent'}
                aria-label={`${joueur.name}, ${String(joueur.placed)} pièces`}
              >
                {joueur.name.slice(0, 1).toUpperCase()}
              </li>
            ))}
          </ul>
        )}
        <BoutonSon />
        <button type="button" className="rond" onClick={() => setCarnet(true)} aria-label="Le carnet : joueurs, aides, quitter">
          <Icone nom="carnet" />
        </button>
      </header>

      <div
        ref={verreRef}
        className={`tp-verre${game.total - game.done === 1 ? ' tp-verre--derniere' : ''}`}
        data-testid="verre"
        onPointerDown={auDoigt}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div ref={mondeRef} className="monde">
          <div
            className="board-frame"
            style={{
              width: cadre.w,
              height: cadre.h,
              ['--cw' as string]: `${String(cell.w)}px`,
              ['--ch' as string]: `${String(cell.h)}px`,
            }}
          >
            <span className="lame lame--h lame--haut" aria-hidden="true" />
            <span className="lame lame--h lame--bas" aria-hidden="true" />
            <span className="lame lame--v lame--gauche" aria-hidden="true" />
            <span className="lame lame--v lame--droite" aria-hidden="true" />
          </div>
          {calque && <div className="monde-calque" aria-hidden="true" />}
          {trame && <Trame game={game} cell={cell} />}
          {image !== null && <Tirees game={game} image={image} cadre={cadre} />}

          {/* La case d'arrivée respire tant qu'on tient sa pièce : la même aide
              qu'au PC, et comme au PC elle ne dit rien avant la prise. */}
          {montre?.pieces.map((piece) => (
            <i
              key={piece.id}
              className="monde-halo"
              data-testid={`halo-${String(piece.id)}`}
              aria-hidden="true"
              style={{ left: piece.col * cell.w, top: piece.row * cell.h, width: cell.w, height: cell.h }}
            />
          ))}
          <div
            ref={viseeRef}
            className="visee"
            aria-hidden="true"
            style={{
              opacity: 0,
              width: (enMain?.bloc.cols ?? 1) * cell.w,
              height: (enMain?.bloc.rows ?? 1) * cell.h,
            }}
          />

          {dessus.map((bloc) => {
            const at = ou(bloc.ancre);
            const x = (at.x + (bloc.col - bloc.ancre.col) * grid.cellW) * cadre.w;
            const y = (at.y + (bloc.row - bloc.ancre.row) * grid.cellH) * cadre.h;
            return (
              <div
                key={bloc.cle}
                data-surverre={bloc.cle}
                className={`monde-bloc${choisie === bloc.cle ? ' monde-bloc--choisi' : ''}`}
                style={{
                  transform: `translate(${String(x)}px, ${String(y)}px)`,
                  zIndex: bloc.pieces.length > 1 ? 9 : 10,
                }}
              >
                <Morceau bloc={bloc} cell={cell} grid={grid} bords={tri === 'bords'} />
              </div>
            );
          })}
          <Tenus blocs={ailleurs} cadre={cadre} cell={cell} game={game} room={room} />
          {eclats.map((piece) => (
            <div
              key={piece.id}
              className="eclat"
              aria-hidden="true"
              style={{
                left: (piece.col - 0.22) * cell.w,
                top: (piece.row - 0.22) * cell.h,
                width: cell.w * 1.44,
                height: cell.h * 1.44,
                clipPath: contour(piece.edges, cell),
              }}
            />
          ))}
          <Mains room={room} frame={cadre} cell={cell} />
          {!decoupee && adresse !== '' && <div className="monde-entiere" data-testid="board-intro" aria-hidden="true" />}
        </div>

        {blocChoisi !== null && (
          <p className="tp-consigne" role="status">
            {caseChoisiePetite ? 'Touchez le cadre pour approcher' : 'Touchez sa place dans le cadre'}
          </p>
        )}
        {!connecte && (
          <div className="tp-coupure" role="alert">
            <b>Le courant a sauté</b>
            <span>Vos pièces posées n’ont pas bougé. La lumière revient toute seule…</span>
          </div>
        )}
      </div>

      <section className="tp-reserve" aria-label="La réserve : pièces à poser" inert={!connecte}>
        <div className="tp-tete">
          <button
            type="button"
            className={`tp-photo${photo ? ' on' : ''}`}
            aria-label="Voir la photo : maintenir, ou toucher"
            aria-pressed={photo}
            onPointerDown={(event) => {
              const appui = performance.now();
              const dejaVue = photo;
              if (!dejaVue) photoOuverte.current = appui;
              setPhoto(true);
              vibrer(6);
              const lever = (fin: PointerEvent): void => {
                if (fin.pointerId !== event.pointerId) return;
                window.removeEventListener('pointerup', lever);
                window.removeEventListener('pointercancel', lever);
                // Maintenue, elle se referme en lâchant ; touchée, elle reste.
                if (dejaVue || performance.now() - appui > 320) setPhoto(false);
              };
              window.addEventListener('pointerup', lever);
              window.addEventListener('pointercancel', lever);
            }}
            onClick={(event) => {
              // Au clavier ou par un lecteur d'écran, aucun doigt ne s'est posé.
              if (event.detail === 0) setPhoto((avant) => !avant);
            }}
            onContextMenu={(event) => event.preventDefault()}
          />
          {couche ? (
            <button
              type="button"
              className="tp-tri"
              onClick={() => setTri(suivant.id)}
              aria-label={`Tri : ${TRIS.find((entree) => entree.id === tri)?.nom ?? ''}. Passer à ${suivant.nom}`}
            >
              <small>Tri</small>
              {TRIS.find((entree) => entree.id === tri)?.nom}
            </button>
          ) : (
            <div className="tp-tris" role="group" aria-label="Trier la réserve">
              {TRIS.map((entree) => (
                <button
                  key={entree.id}
                  type="button"
                  aria-pressed={tri === entree.id}
                  onClick={() => {
                    setTri(entree.id);
                    vibrer(6);
                  }}
                >
                  {entree.nom}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className={`tp-loupe${pres ? ' on' : ''}`}
            onClick={() => basculer()}
            aria-label={pres ? 'Voir tout le cadre' : 'Approcher'}
          >
            <Icone nom={pres ? 'recul' : 'loupe'} />
          </button>
          <button
            type="button"
            className="tp-etaler"
            onClick={() => setEtalee(true)}
            aria-label={`Étaler la réserve : ${String(attente.length)} à poser`}
          >
            <Icone nom="etaler" />
            <b>{attente.length}</b>
          </button>
        </div>
        {attente.length === 0 ? (
          <p className="tp-vide">
            {dessus.length + ailleurs.length > 0
              ? 'Réserve vide : les dernières pièces sont sur le verre.'
              : 'Réserve vide.'}
          </p>
        ) : (
          <Reserve
            key={`${tri}-${poche}`}
            blocs={reserve}
            sens={couche ? 'y' : 'x'}
            lignes={lignes}
            cell={cell}
            grid={grid}
            bords={tri === 'bords'}
            choisie={choisie}
            enMain={cleMain}
            onTirer={(bloc, pointeur, x, y) => prendre(bloc, 'reserve', pointeur, x, y)}
            onToucher={toucher}
          />
        )}
      </section>

      {photo && (
        <div
          className="tp-regard"
          onClick={() => {
            // Le toucher qui l'ouvre finit sur elle : il ne doit pas la refermer.
            if (performance.now() - photoOuverte.current > 350) setPhoto(false);
          }}
        >
          <img src={adresse} alt="La photo complète" draggable={false} />
        </div>
      )}

      {etalee && (
        <div className="tp-etale" role="dialog" aria-modal="true" aria-label="La réserve étalée">
          <header>
            <h2>
              La réserve <small>{attente.length} à poser</small>
            </h2>
            <button type="button" className="rond" onClick={() => setEtalee(false)} aria-label="Refermer la réserve">
              <Icone nom="replier" />
            </button>
          </header>
          <Reserve
            key={tri}
            blocs={reserve}
            sens="y"
            lignes={colonnes}
            cell={cell}
            grid={grid}
            bords={tri === 'bords'}
            choisie={choisie}
            enMain={null}
            onToucher={toucher}
          />
          <div className="tp-tris" role="group" aria-label="Trier la réserve">
            {TRIS.map((entree) => (
              <button key={entree.id} type="button" aria-pressed={tri === entree.id} onClick={() => setTri(entree.id)}>
                {entree.nom}
              </button>
            ))}
          </div>
        </div>
      )}

      {enMain !== null && (
        <div ref={mainRef} className="main" data-testid="main" aria-hidden="true">
          <Morceau bloc={enMain.bloc} cell={cell} grid={grid} classe="piece--lifted" />
        </div>
      )}

      {carnet && (
        <Carnet
          room={room}
          game={game}
          calque={calque}
          trame={trame}
          onCalque={() => setCalque((avant) => !avant)}
          onTrame={() => setTrame((avant) => !avant)}
          onZoom={zoomer}
          onToutVoir={() => {
            const tout = toutVoir();
            retenir(tout);
            aller(tout);
          }}
          onFermer={() => setCarnet(false)}
        />
      )}
    </div>
  );
}

/**
 * Les pièces dans la main d'un autre joueur, là où il les tient.
 *
 * À part, et seul abonné aux glissements : vingt messages par seconde ne
 * doivent pas redessiner la table.
 */
function Tenus({
  blocs,
  cadre,
  cell,
  game,
  room,
}: {
  blocs: Bloc[];
  cadre: Taille;
  cell: Taille;
  game: GameView;
  room: RoomView;
}): JSX.Element {
  const fantomes = useStore((state) => state.dragging);
  return (
    <>
      {blocs.map((bloc) => {
        const tenue = bloc.pieces.find((piece) => fantomes[piece.id] !== undefined) ?? bloc.ancre;
        const at = fantomes[tenue.id] ?? tenue.at;
        const x = (at.x + (bloc.col - tenue.col) * game.grid.cellW) * cadre.w;
        const y = (at.y + (bloc.row - tenue.row) * game.grid.cellH) * cadre.h;
        const joueur = room.players.find((entree) => entree.id === bloc.ancre.heldBy);
        return (
          <div
            key={bloc.cle}
            className="monde-bloc monde-bloc--tenu"
            style={{
              transform: `translate(${String(x)}px, ${String(y)}px)`,
              zIndex: 800,
              ['--held-color' as string]: joueur?.color ?? '#8a8078',
            }}
          >
            <Morceau bloc={bloc} cell={cell} grid={game.grid} classe="piece--held" />
          </div>
        );
      })}
    </>
  );
}

/** La trame : le vrai contour de chaque case encore vide, bosses et creux. */
function Trame({ game, cell }: { game: GameView; cell: Taille }): JSX.Element {
  const traces = useMemo(
    () => new Map(game.pieces.map((piece) => [piece.id, piecePath(piece.edges)])),
    // Les bords sont fixés à la découpe : une fois par partie suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game.startedAt, game.total],
  );
  return (
    <svg className="monde-trame" width="1" height="1" aria-hidden="true">
      {game.pieces
        .filter((piece) => !piece.placed)
        .map((piece) => (
          <path
            key={piece.id}
            d={traces.get(piece.id)}
            transform={`translate(${String((piece.col - OVER) * cell.w)} ${String((piece.row - OVER) * cell.h)}) scale(${String(cell.w)} ${String(cell.h)})`}
          />
        ))}
    </svg>
  );
}

/** Le temps qui court : un composant à part, seul à se réveiller chaque seconde. */
function Temps({ depuis, jusqua }: { depuis: number; jusqua: number | null }): JSX.Element {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    if (jusqua !== null) return;
    const minuteur = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(minuteur);
  }, [jusqua]);
  const s = Math.floor(Math.max(0, (jusqua ?? maintenant) - depuis) / 1000);
  const deux = (n: number): string => String(n).padStart(2, '0');
  return (
    <span className="tp-temps" aria-label="Temps écoulé">
      {s >= 3600 ? `${String(Math.floor(s / 3600))}:${deux(Math.floor((s % 3600) / 60))}` : `${deux(Math.floor(s / 60))}:${deux(s % 60)}`}
    </span>
  );
}

