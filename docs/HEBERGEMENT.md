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

## Ce que l'étude a dit d'autre, et qui n'est pas encore fait

Huit agents ont étudié le jeu avant sa construction, bancs d'essai à l'appui.
Trois de leurs conclusions ont été appliquées tout de suite ; les autres sont
notées ici plutôt qu'oubliées.

**Appliqué.** L'ombre portée ne suit plus que les pièces en vol : mesurée par
pièce et sur mille pièces, elle multipliait par onze le temps de tracé d'une
image — six millisecondes devenaient soixante-dix, et le jeu passait sous les
vingt images par seconde. Les glissements sont maintenant accumulés côté serveur
et diffusés à vingt battements par seconde, une trame pour toute la table : huit
joueurs coûtent vingt messages par seconde au lieu de cent soixante. Et une
image trop petite ou trop panoramique est refusée avec une phrase qui dit
pourquoi.

**Pas fait, et assumé pour l'instant.**

*Le rendu en canvas plutôt qu'en DOM.* Mesure de l'étude : mille pièces en DOM
coûtent cent trente millisecondes de montage sur un portable récent, six cent
cinquante sur un téléphone milieu de gamme, et dépassent le seuil de nœuds au
delà duquel un audit de performance se plaint. Jusqu'à cent pièces, le DOM est
parfait et donne gratuitement les évènements de pointeur, le focus clavier et
les outils du navigateur. À trois cents et au-delà, il faudra passer au canvas
avec des pièces pré-cuites en atlas — et ce sera une réécriture du seul fichier
`Board.tsx`, pas du jeu.

*La quantification des positions.* Elles voyagent en nombres à virgule ; deux
entiers courts suffiraient et diviseraient la trame par deux. Sans effet tant
qu'on est à quelques joueurs.

*L'envoi de l'image hors du canal.* Elle passe aujourd'hui par le socket, en une
fois. Un dépôt direct vers un stockage d'objets serait plus robuste — surtout
avec le plafond d'invocation — mais ajoute une dépendance pour un gain qui ne se
voit qu'à plusieurs tables simultanées.

*L'annulation.* Le geste raté le plus fréquent est le glissement d'un gros
groupe au mauvais endroit. Un historique des derniers lâchers, côté serveur,
avec annulation limitée à ses propres actions, serait le premier ajout à faire.
