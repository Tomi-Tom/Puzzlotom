# Puzzlotom

**TBP-008** · Votre image, découpée en pièces, à reconstituer seul ou jusqu'à six sur la même table.

- En ligne : https://puzzlotom.tombp.fr
- Statut : jouable, affiché dans l'arcade (https://arcade.tombp.fr)
- Dépôt : https://github.com/Tomi-Tom/Puzzlotom

## Reprendre en 2 minutes

Prendre **Node 24**. `package.json` annonce « 20 ou plus », mais Vitest, jsdom et Wrangler, dans les
versions verrouillées, demandent au moins 22.22.

```bash
npm install
npm run dev          # salon local sur le port 3007 + page sur http://localhost:5178
```

`npm run dev` compile le moteur, puis lance les deux ensemble. Séparément : `npm run dev:server`
et `npm run dev:client`. Pour changer le port du salon, poser la même valeur dans `PORT` (serveur) et
`PUZZLOTOM_PORT` (page).

Avant de livrer :

```bash
npm run check                            # types, tests, construction
npm run smoke:ws -w @puzzlotom/server    # une partie de bout en bout sur un salon local
npm run verify                           # deux navigateurs finissent un puzzle de douze pièces
```

`npm run verify` installe Chromium si besoin et demande un `npm run dev` lancé à côté ; ses captures
vont dans `docs/refonte/captures/`. `npm run smoke:endurance -w @puzzlotom/server` tient une connexion
six minutes et exige `PUZZLOTOM_CHANNEL_URL`.

## Où est quoi

```
packages/
  engine/   découpe, groupes de pièces, aimantation, en TypeScript pur
  server/   le salon : tables, image, pièces tenues. Partagé avec le worker
  worker/   le salon en production (Cloudflare Worker + Durable Object)
  client/   la page (React, Vite, Tailwind)
scripts/    partie jouée au navigateur
docs/       hébergement, captures
vendor/     copie figée du paquet commun @tombp/arcade
```

À ouvrir en premier :

- **Règles** : `packages/engine/src/game.ts` (pièces et groupes), `cut.ts` (découpe), `types.ts`
- **Réseau** : `packages/engine/src/protocol.ts` (messages), `channel.ts` (connexion)
- **Serveur** : `packages/server/src/rooms.ts` (tables et image), `wire.ts` (messages et glissements)
- **Production** : `packages/worker/src/index.ts`, `porte.ts` (sites admis, limite de débit)
- **Page** : `packages/client/src/main.tsx`, `App.tsx`, puis `screens/Home.tsx`, `Lobby.tsx`, `Table.tsx`
- **Plateau** : `packages/client/src/components/Board.tsx` (tout le geste de déplacement)
- **Image et cadrage** : `packages/client/src/lib/image.ts`, `shape.ts`, `viewport.ts`
- **Décor et styles** : `packages/client/src/decor/`, `chambre.css`, `styles.css`

## Comment ça marche

1. L'image est d'abord **redessinée sur l'appareil du joueur** : 1600 pixels de grand côté, compressée,
   sans ses informations cachées, position GPS comprise. Elle part ensuite au salon (`room:image`).
2. Pendant qu'on fait glisser une pièce, la position est relayée aux autres (`game:drag`) sans être
   enregistrée : le serveur l'envoie au plus toutes les 50 ms.
3. **Au lâcher** (`game:act`), le serveur décide avec le moteur si la pièce s'accroche. C'est la seule
   vérité ; rien ne s'assemble en cours de geste.

Trois idées portent le jeu : le **groupe** est la seule structure qui compte (deux pièces assemblées
bougent ensemble) ; l'assemblage se décide au lâcher ; un glissement écrit directement dans la page
sans passer par React, sinon cinq cents pièces ne suivraient pas.

**Réglages.** De 12 à 500 pièces, rotation possible (désactivée par défaut). Le nombre demandé est
ajusté au format de l'image, et le compte réel est affiché avant de commencer.

**État.** Positions et image vivent en mémoire dans un seul Durable Object (un petit serveur à
exemplaire unique chez Cloudflare). Rien n'est stocké après la partie.

**Coupure.** Un jeton dans le navigateur (`puzzlotom.token.` suivi du code) rend la place ; la page
redemande toute la table à chaque reconnexion. On peut rejoindre en cours de partie. Une pièce tenue
est réservée 6 s sans nouvelle ; une table vide disparaît après 30 min. Il n'y a pas de robots.

## L'univers et le téléphone

**Le téléphone a ses propres écrans**, dans `packages/client/src/poche/`.
L'ordinateur et la tablette gardent les leurs.

« La Chambre noire » : un labo photo en sous-sol, à 22 h, où l'image sort du bac. Polices Instrument
Serif, IBM Plex Sans Condensed, Nanum Pen Script et Share Tech Mono (Google Fonts).

Sur grand écran, tout est calé sur une unité `--u` qui suit la taille de la fenêtre ; le seuil (900 × 540)
est dans `packages/client/src/chambre.css`. En dessous, `packages/client/src/lib/viewport.ts` serre le
cadrage et les commandes passent dans un tiroir.

## Mise en ligne

- **La page part toute seule** : chaque push sur `main` est reconstruit par Vercel (`vercel.json`).
- **Le serveur se déploie à la main**, après `npx wrangler login` une fois :

```bash
npm run build -w @puzzlotom/engine && npm run deploy -w @puzzlotom/worker
```

Santé du serveur : https://puzzlotom-salon.yamstom-worker.workers.dev/health

Variables (noms seulement) : `VITE_CHANNEL_URL` (adresse du serveur, posée dans `vercel.json`),
`ORIGINES` (sites admis, dans `packages/worker/wrangler.jsonc`), `PORT`, `PUZZLOTOM_PORT` ; pour les
essais, `PUZZLOTOM_URL`, `PUZZLOTOM_CHANNEL_URL`, `PUZZLOTOM_HOLD_MS`, `PUZZLOTOM_BANC` (construit le
banc de mesure `packages/client/banc.html`).

## Pièges connus

Les trois premiers sont détaillés dans [docs/HEBERGEMENT.md](docs/HEBERGEMENT.md).

- **L'horloge du serveur en ligne n'avance pas** tant qu'il ne lit ni n'écrit de stockage. La durée de
  fin peut donc afficher `0:00`, et les délais (pièce tenue, reconnexion, ménage) en souffrent aussi.
- **Un seul objet tient toutes les tables** : s'il tombe, plus personne ne joue, et `/health` reste
  pourtant au vert car il ne passe pas par lui.
- Au-delà d'environ 300 pièces, l'affichage devient lourd ; il faudrait passer
  `packages/client/src/components/Board.tsx` en canvas.
- **Redéployer le worker ferme toutes les tables en cours.**
- `packages/worker/src/porte.test.ts` n'est lancé par aucune commande : le worker n'a pas de script `test`.
- Changer une fiche au hub ne change rien ici tant que l'archive de `vendor/` n'est pas remplacée.

## Documentation

- [docs/HEBERGEMENT.md](docs/HEBERGEMENT.md) : à lire avant de toucher au multijoueur
