# Puzzlotom

Votre image, découpée en pièces, à reconstituer seul ou à plusieurs sur la même
table. On dépose une photo, on choisit un nombre de pièces, et le puzzle se
mélange autour du cadre.

En ligne : https://puzzlotom.tombp.fr · Retour au rack : https://arcade.tombp.fr

## Ce qui se règle

Le nombre de pièces — de 12 à 500 — et la rotation, désactivée par défaut parce
qu'elle multiplie par quatre la recherche de chaque pièce. Le compte annoncé est
un vœu : la grille s'ajuste au format de l'image pour que les pièces restent
carrées, et le compte réel est affiché avant de commencer.

## L'image

Elle ne quitte jamais votre appareil sans avoir été redessinée : réduite à mille
six cents pixels de grand côté, recompressée, et **débarrassée de ses
métadonnées** au passage — dont la position GPS qu'un téléphone enregistre par
défaut. Elle part ensuite vers les joueurs que vous invitez, et nulle part
ailleurs : rien n'est stocké après la partie.

## L'organisation

```
packages/engine   découpe, groupes, aimantation — pur et testé
packages/server   les tables, l'image, les verrous ; salon local sur `ws`
packages/worker   le même salon dans un Durable Object (Cloudflare)
packages/client   React + Vite
```

Trois idées portent le jeu :

- **le groupe est la seule structure qui compte** — deux pièces assemblées se
  déplacent ensemble, et tout le reste s'en déduit ;
- **l'assemblage se décide au lâcher**, jamais pendant le glissement : décider en
  cours de route ferait sauter les pièces sous le doigt ;
- **un glissement ne passe pas par React** — cinq cents pièces à soixante images
  par seconde, c'est le DOM qu'on écrit directement, sinon rien ne suit.

## Développer

```bash
npm install
npm run dev      # client sur 5178, salon local sur 3007 (Vite relaie /ws)
npm test         # moteur, serveur et client
npm run check    # typecheck, tests, build — le filet avant de pousser
npm run verify   # une partie complète jouée à deux, aux trois formats
```

`npm run verify` demande un `npm run dev` lancé à côté : il ouvre deux
navigateurs, joue un puzzle de douze pièces jusqu'au bout en alternant l'hôte
et l'invité, et échoue si l'invité ne voit pas la partie se terminer. Les
captures atterrissent dans `docs/refonte/captures/`.

À lire avant de toucher au multijoueur : [`docs/HEBERGEMENT.md`](docs/HEBERGEMENT.md).
