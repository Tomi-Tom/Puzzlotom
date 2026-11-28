# Où ce jeu doit tourner

> **Statut : la bascule est faite dans le dépôt — le client de production
> vise le Durable Object `puzzlotom-salon`, et la fonction Vercel n'existe
> plus. Vérifié en local le 9 septembre 2026 : `npm run smoke:ws` vert, et
> `npm run smoke:endurance -w @puzzlotom/server` contre un serveur local,
> deux connexions, zéro coupure après 360 s, la seconde retrouve la table et
> l'image de la première.**
>
> **Le worker est déployé, et il répond.** Vérifié le 14 septembre 2026 au
> soir contre `wss://puzzlotom-salon.yamstom-worker.workers.dev/ws` :
> `smoke:ws` rend « Tout est vert. » ; `smoke:endurance` tient 360 s sans une
> coupure, et la seconde connexion retrouve la table et l'image de la
> première ; et une partie complète à deux, jouée au navigateur depuis un
> build de production, va jusqu'à `12 / 12`. Le plafond des trois cent quinze
> secondes, qui était la raison de tout ce document, n'existe plus.
>
> **Deux choses restent à savoir, et elles tiennent au Worker :**
>
> 1. **L'horloge de l'objet n'avance pas.** Un Worker ne remet son horloge à
>    l'heure qu'après une entrée-sortie, et le salon n'en fait aucune : il ne
>    lit ni n'écrit de stockage. Mesuré, `game.startedAt` identique à la
>    milliseconde après neuf secondes de temps réel. La graine du mélange n'en
>    dépend plus (`rooms.ts`), mais la durée affichée en fin de partie
>    (`0:00` en ligne), le bail sur une pièce tenue, le délai de reconnexion et
>    le ménage des tables inactives, eux, en dépendent encore.
> 2. **Un seul objet nommé tient toutes les tables.** C'est ce qui règle le
>    défaut des fonctions, et c'est aussi un point unique de rupture : le
>    14 septembre au soir, l'objet a rendu `500` sur toute poignée de main
>    WebSocket pendant plusieurs minutes — donc plus aucune table pour
>    personne — pendant que `/health` restait vert, cette route ne le
>    traversant pas. Il est reparti seul.

Puzzlotom garde deux choses en mémoire pendant une partie : les positions des
pièces, et **l'image**. C'est la seule de la collection qui pèse — quelques
centaines de kilooctets par table.

Or le serveur était déployé comme une fonction. Mesuré en production sur les
jeux voisins, et documenté dans `Belotom/docs/RESEAU.md` :

- toute connexion est coupée au bout de trois cent quinze secondes, soit la
  durée maximale d'une invocation ;
- sous la charge, la plateforme démarre **un processus par connexion** —
  vingt-quatre connexions simultanées en ont donné seize — et chacun a sa propre
  mémoire.

Pour un jeu de cartes, la seconde conséquence donne « aucune table avec ce
code ». Ici, elle donne pire : deux joueurs peuvent atterrir sur deux processus,
et le second ne trouve **ni la table ni l'image**. Une image envoyée à un
processus n'existe pas dans l'autre.

## Ce que cela donnait, en fonctions

| Usage | État |
| --- | --- |
| **Seul** | Rien à craindre. Une seule connexion, un seul processus, l'image et les pièces vivent au même endroit. La coupure des cinq minutes se voit à peine : le client se reconnecte et retrouve sa table. |
| **À plusieurs** | Fonctionne quand les joueurs arrivent à quelques secondes d'écart, sur le même processus. Casse quand ils cliquent en même temps, ce qui est précisément ce que font des gens à qui l'on vient d'envoyer un lien. |

Le jeu était donc livré, et bon en solo. Le multijoueur restait une promesse à
moitié tenue tant qu'il vivait là.

## La correction, faite

La même que pour Belotom et Yamstom : sortir le salon des fonctions et le mettre
dans un processus qui vit. Le transport était déjà écrit — le canal WebSocket
natif (`packages/engine/src/channel.ts`, `packages/server/src/channel-io.ts`) et
le Durable Object `Salon` (`packages/worker/src/index.ts`) — et éteint par
défaut. Il ne restait qu'à l'allumer :

1. `vercel.json` construit le client avec
   `VITE_CHANNEL_URL=https://puzzlotom-salon.yamstom-worker.workers.dev` ;
2. le bloc `functions` et `api/socket.ts` ont disparu ;
3. `npm run deploy -w @puzzlotom/worker` met le salon en ligne.

Un Durable Object n'a ni plafond d'invocation, ni deuxième mémoire : une table,
un objet, partout.

Depuis le 28 novembre 2026, c'est le **seul** chemin réseau : Socket.IO a
quitté le dépôt. En développement, `npm run dev` lance le client et un salon
Node local (`packages/server`, paquet `ws`) qui parle exactement le protocole
du Worker ; Vite relaie `/ws` jusqu'à lui, et le client, sans
`VITE_CHANNEL_URL`, vise sa propre origine.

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
