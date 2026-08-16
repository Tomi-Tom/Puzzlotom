# Où ce jeu doit tourner

> **Statut : hébergé en fonctions, ce qui convient au solo et pas au
> multijoueur. La migration est préparée, elle attend une décision.**

Puzzlotom garde deux choses en mémoire pendant une partie : les positions des
pièces, et **l'image**. C'est la seule de la collection qui pèse — quelques
centaines de kilooctets par table.

Or le serveur est déployé comme une fonction. Mesuré en production sur les jeux
voisins, et documenté dans `Belotom/docs/RESEAU.md` :

- toute connexion est coupée au bout de trois cent quinze secondes, soit la
  durée maximale d'une invocation ;
- sous la charge, la plateforme démarre **un processus par connexion** —
  vingt-quatre connexions simultanées en ont donné seize — et chacun a sa propre
  mémoire.

Pour un jeu de cartes, la seconde conséquence donne « aucune table avec ce
code ». Ici, elle donne pire : deux joueurs peuvent atterrir sur deux processus,
et le second ne trouve **ni la table ni l'image**. Une image envoyée à un
processus n'existe pas dans l'autre.

## Ce que cela donne aujourd'hui

| Usage | État |
| --- | --- |
| **Seul** | Rien à craindre. Une seule connexion, un seul processus, l'image et les pièces vivent au même endroit. La coupure des cinq minutes se voit à peine : le client se reconnecte et retrouve sa table. |
| **À plusieurs** | Fonctionne quand les joueurs arrivent à quelques secondes d'écart, sur le même processus. Casse quand ils cliquent en même temps, ce qui est précisément ce que font des gens à qui l'on vient d'envoyer un lien. |

Le jeu est donc livré, et il est bon en solo. Le multijoueur est une promesse à
moitié tenue tant qu'il vit là.

## La correction

La même que pour les autres jeux, et elle ne demande aucun changement de code :
sortir le serveur temps réel des fonctions et le mettre dans un processus qui
vit. Le `Dockerfile` et le `fly.toml` de Belotom s'appliquent tels quels, à trois
noms près.

Une fois la machine en ligne :

1. remplacer `VITE_SOCKET_PATH=/api/socket` par `VITE_SERVER_URL=https://…` dans
   `vercel.json` ;
2. supprimer le bloc `functions` et le fichier `api/socket.ts` ;
3. redéployer le client.

Hors Vercel, le serveur bascule seul sur `/socket.io`, et le client suit.

## Ce qui a été fait pour limiter les dégâts en attendant

- L'image est **réduite et compressée sur l'appareil du joueur** avant d'être
  envoyée : mille six cents pixels de grand côté, WebP, quelques centaines de
  kilooctets au lieu de plusieurs mégaoctets. Moins de mémoire par table, et un
  envoi qui passe en une fois.
- Les glissements en cours **ne passent pas par la machine à états** : ils sont
  relayés et oubliés. Le seul état qui compte est celui des pièces lâchées, ce
  qui limite ce qu'une reprise doit reconstruire.
- Le client **redemande la table** à chaque reconnexion, avec son jeton.
