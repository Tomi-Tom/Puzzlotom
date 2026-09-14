#!/usr/bin/env node
/**
 * Un automate joue une partie entière à deux, et capture les trois formats.
 *
 * C'est le P0 de l'audit rejoué en continu, et c'est la seule raison d'être de
 * ce script : « une pièce posée par l'hôte n'apparaît jamais chez l'invité ».
 * Un test de rendu ne peut pas le prouver — il faut deux navigateurs, un vrai
 * serveur entre eux, et de vrais gestes de souris. Le script échoue donc si
 * **l'invité** ne voit pas le compteur atteindre 12 / 12 et l'écran de fin —
 * et si une main de joueur reste posée sur une table où plus rien n'est tenu,
 * qui est l'autre moitié du même défaut.
 *
 * Trois choix méritent d'être dits.
 *
 * **L'image est fabriquée ici, pas commitée.** Le jeu refuse toute image de
 * moins de 800 px de grand côté (`MIN_LONG_SIDE`, `lib/image.ts`) : le pixel
 * transparent qui sert de fixture partout ailleurs dans la collection serait
 * rejeté à l'accueil. On encode donc un PNG de 900 × 900 en quelques lignes de
 * `zlib`, plutôt que d'ajouter un fichier binaire au dépôt.
 *
 * **Aucun crochet de test dans le jeu.** Les pièces sont prises et lâchées à la
 * souris, aux vraies coordonnées : `mouse.down`, `mouse.move`, `mouse.up`. Un
 * évènement `window.dispatchEvent` maison aurait été plus court, mais il aurait
 * fallu l'ajouter au jeu — c'est-à-dire modifier le jeu pour son propre test,
 * et ne plus rien vérifier du chemin qu'un joueur emprunte vraiment.
 *
 * **Le tiroir de tri sert de main sur les petits écrans.** Sous 640 px, « tout
 * voir » cadre volontairement serré et une partie des pièces attend hors champ
 * (`computeFitView`) : l'automate se sert alors du tiroir, exactement comme un
 * joueur au doigt. Au-dessus, tout le plateau tient à l'écran et il attrape les
 * pièces là où elles sont.
 *
 * Usage : `npm run verify`, avec `npm run dev` déjà lancé.
 *         `PUZZLOTOM_URL=… npm run verify` pour viser un autre serveur.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { chromium } from 'playwright';

const BASE = process.env.PUZZLOTOM_URL ?? 'http://localhost:5178';
const PIECES = 12;

/** Les trois formats de `docs/mobile.md`, comme dans toute la collection. */
const FORMATS = [
  { nom: '390x844', width: 390, height: 844 },
  { nom: '360x800', width: 360, height: 800 },
  { nom: '820x1180', width: 820, height: 1180 },
];

const dossier = new URL('../docs/refonte/captures/', import.meta.url);
const vers = (nom) => new URL(nom, dossier).pathname;

/* --- L'image, fabriquée ------------------------------------------------- */

const CRC = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

const crc32 = (buffer) => {
  let c = -1;
  for (const octet of buffer) c = CRC[(c ^ octet) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const bloc = (type, data) => {
  const taille = Buffer.alloc(4);
  taille.writeUInt32BE(data.length);
  const nom = Buffer.from(type, 'ascii');
  const somme = Buffer.alloc(4);
  somme.writeUInt32BE(crc32(Buffer.concat([nom, data])));
  return Buffer.concat([taille, nom, data, somme]);
};

/**
 * Un PNG carré, sans dépendance.
 *
 * Douze aplats distincts sur un dégradé : chaque pièce a sa couleur, ce qui
 * rend les captures lisibles et un mélange visible d'un coup d'œil.
 */
function fabriquerImage(cote) {
  const canal = (valeur) => Math.max(0, Math.min(255, Math.round(valeur)));
  const brut = Buffer.alloc(cote * (cote * 3 + 1));
  let i = 0;
  for (let y = 0; y < cote; y += 1) {
    brut[i] = 0; // filtre « aucun »
    i += 1;
    for (let x = 0; x < cote; x += 1) {
      const u = x / cote;
      const v = y / cote;
      const zone = Math.floor(u * 3) + Math.floor(v * 4) * 3;
      const trame = (x + y) % 90 < 6 ? 30 : 0;
      brut[i] = canal(60 + ((zone * 71) % 150) + u * 45 + trame);
      brut[i + 1] = canal(70 + ((zone * 37) % 130) + v * 45 + trame);
      brut[i + 2] = canal(80 + ((zone * 113) % 140) + (1 - u) * 45 + trame);
      i += 3;
    }
  }
  const entete = Buffer.alloc(13);
  entete.writeUInt32BE(cote, 0);
  entete.writeUInt32BE(cote, 4);
  entete[8] = 8; // 8 bits par canal
  entete[9] = 2; // couleur vraie, sans alpha
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloc('IHDR', entete),
    bloc('IDAT', deflateSync(brut)),
    bloc('IEND', Buffer.alloc(0)),
  ]);
}

/* --- Le plateau, lu depuis le DOM --------------------------------------- */

/**
 * Tout ce qu'il faut pour viser, en une seule lecture.
 *
 * Rien n'est exporté par le jeu pour ce script : les colonnes se lisent sur le
 * sprite du tiroir (`background-size: 300% 400%`), et la position d'arrivée
 * d'une pièce se déduit du cadre, qui est à l'écran. Une pièce n'est
 * « attrapable » que si son centre est dans la fenêtre **et** que c'est bien
 * elle que le navigateur trouve sous ce point : deux pièces se recouvrent
 * souvent, et l'on ne saisit que celle du dessus.
 */
const lirePlateau = () => {
  const cadre = document.querySelector('.board-frame');
  if (cadre === null) return null;
  const rect = cadre.getBoundingClientRect();

  const sprite = document.querySelector('.board-tray-piece');
  const fond = sprite === null ? '' : getComputedStyle(sprite).backgroundSize;
  const parts = /([\d.]+)%\s+([\d.]+)%/.exec(fond);

  const tiroir = document.querySelector('.board-tray');
  const avancement = document.querySelector('.progress-text')?.textContent ?? '';
  const compte = /(\d+)\s*\/\s*(\d+)/.exec(avancement);

  const pieces = [...document.querySelectorAll('[data-testid^="piece-"]')].map((noeud) => {
    const boite = noeud.getBoundingClientRect();
    const cx = boite.left + boite.width / 2;
    const cy = boite.top + boite.height / 2;
    const dessus = document.elementFromPoint(cx, cy)?.closest('[data-testid^="piece-"]');
    return {
      id: Number(noeud.dataset.testid.slice('piece-'.length)),
      cx,
      cy,
      posee: noeud.classList.contains('piece--placed'),
      attrapable: dessus === noeud,
    };
  });

  return {
    cadre: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    vue: { w: window.innerWidth, h: window.innerHeight },
    cols: parts === null ? 0 : Math.round(Number(parts[1]) / 100),
    rows: parts === null ? 0 : Math.round(Number(parts[2]) / 100),
    tiroirVisible: tiroir !== null && getComputedStyle(tiroir).display !== 'none',
    posees: compte === null ? 0 : Number(compte[1]),
    total: compte === null ? 0 : Number(compte[2]),
    pieces,
  };
};

/**
 * Prend une pièce et la pose sur sa case.
 *
 * Le nœud d'une pièce est large de `BOX` cellules et déborde de `OVER` de
 * chaque côté (`lib/shape.ts`), si bien que son **centre** tombe exactement au
 * centre de sa cellule. Viser le centre de la case d'arrivée suffit donc, et
 * l'écart restant est très en deçà de l'aimantation (`SNAP_RATIO`).
 */
function caseDe(plateau, piece) {
  const col = piece.id % plateau.cols;
  const row = Math.floor(piece.id / plateau.cols);
  return {
    x: plateau.cadre.x + ((col + 0.5) * plateau.cadre.w) / plateau.cols,
    y: plateau.cadre.y + ((row + 0.5) * plateau.cadre.h) / plateau.rows,
  };
}

async function poser(page, plateau, piece) {
  const cible = caseDe(plateau, piece);
  await page.mouse.move(piece.cx, piece.cy);
  await page.mouse.down();
  await page.mouse.move(cible.x, cible.y, { steps: 12 });
  await page.mouse.up();
}

/** Attend que le compteur d'avancement dépasse `avant`, ou rend faux. */
async function attendreAvancement(page, avant) {
  try {
    await page.waitForFunction(
      (seuil) => {
        const texte = document.querySelector('.progress-text')?.textContent ?? '';
        const compte = /(\d+)\s*\/\s*(\d+)/.exec(texte);
        return compte !== null && Number(compte[1]) > seuil;
      },
      avant,
      { timeout: 5_000 },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Déplace le plateau pour dégager une pièce qu'on ne peut pas prendre.
 *
 * Au-dessus de 640 px il n'y a pas de tiroir, et deux choses mettent une pièce
 * hors d'atteinte : la barre d'outils, en bas à droite, qui lui passe dessus ;
 * et le bord de l'écran, car « tout voir » ne compte pour le débord des pièces
 * qu'une demi-languette de chaque côté, jamais la cellule entière d'une pièce
 * posée au bord de la zone de mélange (`computeFitView`) — il en reste une
 * dont le centre tombe quelques pixels dehors. Un joueur ferait glisser le
 * feutre ; l'automate aussi, en prenant le plateau sur un point nu.
 */
async function degager(page) {
  const plan = await page.evaluate(() => {
    const surface = document.querySelector('[data-testid="board-surface"]');
    if (surface === null) return null;
    const boite = surface.getBoundingClientRect();

    const coince = [...document.querySelectorAll('[data-testid^="piece-"]')]
      .filter((noeud) => !noeud.classList.contains('piece--placed'))
      .map((noeud) => noeud.getBoundingClientRect())
      .map((r) => ({ cx: r.left + r.width / 2, cy: r.top + r.height / 2 }))
      .find(({ cx, cy }) => document.elementFromPoint(cx, cy)?.closest('[data-testid^="piece-"]') == null);
    if (coince === undefined) return null;

    const dx = boite.left + boite.width / 2 - coince.cx;
    const dy = boite.top + boite.height / 2 - coince.cy;
    const borne = (v, min, max) => Math.max(min, Math.min(max, v));

    // Un point de feutre nu : ni pièce, ni bouton, ni barre par-dessus.
    for (let i = 0; i < 40; i += 1) {
      const x = boite.left + ((i % 8) + 0.5) * (boite.width / 8);
      const y = boite.top + (Math.floor(i / 8) + 0.5) * (boite.height / 5);
      const sous = document.elementFromPoint(x, y);
      if (sous === null || !surface.contains(sous)) continue;
      if (sous.closest('[data-testid^="piece-"]') !== null || sous.closest('button') !== null) continue;
      const fin = {
        x: borne(x + dx, boite.left + 24, boite.right - 24),
        y: borne(y + dy, boite.top + 24, boite.bottom - 24),
      };
      if (Math.hypot(fin.x - x, fin.y - y) < 12) continue;
      return { depart: { x, y }, fin };
    }
    return null;
  });
  if (plan === null) return false;

  await page.mouse.move(plan.depart.x, plan.depart.y);
  await page.mouse.down();
  await page.mouse.move(plan.fin.x, plan.fin.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  return true;
}

/**
 * Pose une pièce depuis cette page, quitte à la faire venir d'abord.
 *
 * Sous 640 px, les pièces hors champ ne s'atteignent que par le tiroir : un
 * appui les ramène au centre du cadre — c'est le geste que le jeu propose au
 * joueur au doigt, et c'est celui que l'automate emprunte. Au-dessus, il
 * déplace le plateau, comme on le ferait à la souris.
 */
async function poserUne(page) {
  for (let essai = 0; essai < 5; essai += 1) {
    const plateau = await page.evaluate(lirePlateau);
    if (plateau === null || plateau.cols === 0) return false;

    // Il faut pouvoir prendre la pièce **et** atteindre sa case : après un
    // déplacement du plateau, le cadre aussi a bougé.
    const piece = plateau.pieces.find((entree) => {
      if (entree.posee || !entree.attrapable) return false;
      const cible = caseDe(plateau, entree);
      return cible.x > 0 && cible.y > 0 && cible.x < plateau.vue.w && cible.y < plateau.vue.h;
    });

    if (piece !== undefined) {
      const avant = plateau.posees;
      await poser(page, plateau, piece);
      return attendreAvancement(page, avant);
    }

    if (plateau.tiroirVisible) {
      const tiroir = page.locator('.board-tray-piece');
      if ((await tiroir.count()) === 0) return false;
      await tiroir.first().click();
      await page.waitForTimeout(300);
      continue;
    }

    if (!(await degager(page))) return false;
  }
  return false;
}

/* --- La partie ----------------------------------------------------------- */

async function jouer(navigateur, format, fixture) {
  const cadrage = { viewport: { width: format.width, height: format.height } };
  const erreurs = [];
  const surveiller = (page) => {
    page.on('pageerror', (erreur) => erreurs.push(String(erreur)));
    page.on('console', (message) => {
      if (message.type() === 'error') erreurs.push(message.text());
    });
    return page;
  };

  const salonHote = await navigateur.newContext(cadrage);
  const hote = surveiller(await salonHote.newPage());

  await hote.goto(BASE);
  await hote.waitForSelector('.drop');
  await hote.screenshot({ path: vers(`partie-accueil-${format.nom}.png`) });

  await hote.setInputFiles('input[type=file]', fixture);
  await hote.waitForSelector('.drop--filled', { timeout: 15_000 });
  await hote.getByLabel('Votre pseudo').fill('Hôte');
  await hote.getByRole('button', { name: String(PIECES), exact: true }).click();
  await hote.getByRole('button', { name: /ouvrir la table/i }).click();

  await hote.waitForSelector('.code', { timeout: 15_000 });
  await hote.waitForSelector('.lobby-preview', { timeout: 15_000 });
  await hote.screenshot({ path: vers(`partie-salon-${format.nom}.png`) });

  const code = (await hote.locator('.code').first().textContent())?.trim() ?? '';
  if (!/^[A-Z]{4}$/.test(code)) throw new Error(`code de table illisible : « ${code} »`);

  const salonInvite = await navigateur.newContext(cadrage);
  const invite = surveiller(await salonInvite.newPage());
  await invite.goto(`${BASE}/#/t/${code}`);
  await invite.getByLabel('Votre pseudo').fill('Invité');
  await invite.getByRole('button', { name: /rejoindre la table/i }).click();
  await invite.waitForSelector('.players', { timeout: 15_000 });

  await hote.getByRole('button', { name: /découper et commencer/i }).click();
  for (const page of [hote, invite]) {
    await page.waitForSelector('[data-testid="board-surface"]', { timeout: 15_000 });
  }
  // La découpe dure 1,2 s avant de laisser voir les pièces (geste 1).
  await hote.waitForTimeout(1_600);

  // On alterne : une pièce posée par l'hôte, la suivante par l'invité. Ce qui
  // est vérifié n'est pas qu'un joueur sache jouer, c'est que chacun voie
  // l'autre jouer.
  const joueurs = [hote, invite];
  let posees = 0;
  let capturePlateau = false;
  for (let tour = 0; tour < PIECES * 4 && posees < PIECES; tour += 1) {
    const page = joueurs[tour % 2];
    if (await poserUne(page)) {
      const plateau = await page.evaluate(lirePlateau);
      posees = plateau?.posees ?? posees;
    }
    if (!capturePlateau && posees >= Math.floor(PIECES / 2)) {
      await hote.waitForTimeout(600);
      await hote.screenshot({ path: vers(`partie-plateau-${format.nom}.png`) });
      capturePlateau = true;
    }
  }

  // Le point qui compte : ce que voit l'INVITÉ, pas ce que l'hôte a fait.
  let verdict = true;
  try {
    await invite.waitForFunction(
      (total) => {
        const texte = document.querySelector('.progress-text')?.textContent ?? '';
        return texte.replace(/\s/g, '') === `${total}/${total}`;
      },
      PIECES,
      { timeout: 10_000 },
    );
    await invite.getByText(/terminé/i).first().waitFor({ timeout: 10_000 });
  } catch {
    verdict = false;
  }

  await invite.waitForTimeout(600);
  await invite.screenshot({ path: vers(`partie-fin-invite-${format.nom}.png`) });

  const avancement = (await invite.locator('.progress-text').first().textContent())?.trim() ?? '—';

  /*
   * Le second verdict, et c'est encore le P0 de la tâche 1.1.
   *
   * Une table finie ne tient plus rien : il ne doit donc plus y rester une
   * seule main de joueur. C'est ce que le nettoyage d'`applySync` promet, et
   * c'est ce qu'aucun test de rendu ne peut prouver — il faut deux clients et
   * un serveur pour que les messages se croisent.
   */
  const fantomes =
    (await hote.locator('.board-cursor').count()) +
    (await invite.locator('.board-cursor').count());

  await salonInvite.close();
  await salonHote.close();

  return { verdict, avancement, posees, fantomes, erreurs };
}

/* --- Le déroulé ---------------------------------------------------------- */

await mkdir(dossier, { recursive: true });
const fixture = join(tmpdir(), 'puzzlotom-fixture.png');
await writeFile(fixture, fabriquerImage(900));

const navigateur = await chromium.launch();
let echecs = 0;

for (const format of FORMATS) {
  const bilan = await jouer(navigateur, format, fixture);
  const etat = bilan.verdict ? '✓' : '✗';
  console.log(
    `[${format.nom}] partie jouée à deux — l'invité voit ${bilan.avancement} ${etat}` +
      `, ${bilan.fantomes === 0 ? 'aucune main restée sur la table ✓' : `${bilan.fantomes} main(s) restée(s) ✗`}`,
  );
  if (!bilan.verdict) {
    console.error(
      `  ÉCHEC : l'invité n'a pas vu la partie se terminer (${bilan.posees} / ${PIECES} posées côté hôte).`,
    );
    echecs += 1;
  }
  if (bilan.fantomes > 0) {
    console.error('  ÉCHEC : un fantôme de main survit à la fin de la partie (P0 de la tâche 1.1).');
    echecs += 1;
  }
  if (bilan.erreurs.length > 0) {
    console.error(`  erreurs console : ${bilan.erreurs.join(' | ')}`);
    echecs += 1;
  }
}

await navigateur.close();

console.log(
  `\nCaptures dans docs/refonte/captures/. ${
    echecs === 0
      ? 'Partie complète jouée et capturée aux trois formats — l’invité voit la fin.'
      : `${echecs} point(s) à corriger.`
  }`,
);
process.exit(echecs === 0 ? 0 : 1);
