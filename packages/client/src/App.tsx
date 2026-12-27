/**
 * La racine : la connexion, le choix de l'écran, les avis.
 *
 * Le serveur envoie une vérité complète à chaque `sync`, et les glissements des
 * autres arrivent à part, par `drag` : ils ne touchent jamais la vérité, ils
 * peignent juste des pièces qui bougent. Voir `lib/store.ts`.
 */

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, type JSX } from 'react';

import type { DragPayload, SyncPayload } from '@puzzlotom/engine';

import { entree, sortie } from './audio/bruitages.js';
import { Labo } from './decor/Labo.js';
import { joinTable } from './lib/actions.js';
import { loadName, loadToken } from './lib/identity.js';
import { useRoute } from './lib/router.js';
import { socket } from './lib/socket.js';
import { useStore } from './lib/store.js';
import { Home } from './screens/Home.js';
import { Lobby } from './screens/Lobby.js';
import { Table } from './screens/Table.js';

export default function App(): JSX.Element {
  const code = useRoute();
  const connected = useStore((state) => state.connected);
  const room = useStore((state) => state.room);
  const game = useStore((state) => state.game);
  const notices = useStore((state) => state.notices);

  useEffect(() => {
    const store = useStore.getState();

    const onSync = (payload: SyncPayload): void => {
      /*
       * La première vraie lecture des évènements du serveur.
       *
       * Le client les jetait depuis le premier jour : il ne regardait que
       * l'état complet, si bien qu'une pièce posée par un autre joueur
       * apparaissait sans rien annoncer. Le `placed` d'un autre que soi sonne
       * plus discrètement que le sien — on doit l'entendre sans le confondre
       * avec le retour de son propre geste.
       */
      // `store` a été lu une fois au montage : l'identité du joueur, elle,
      // arrive après. On la relit à chaque message.
      const etat = useStore.getState();
      const autrui = payload.events.some(
        (event) => event.type === 'placed' && event.by !== etat.playerId,
      );

      // Un joueur de moins qu'au message précédent : quelqu'un s'est levé.
      const avant = etat.room?.players.length ?? 0;
      store.applySync(payload.room, payload.game);
      if (autrui) entree();
      else if (avant > payload.room.players.length) sortie();
    };
    const onDrag = (payload: DragPayload): void => {
      store.ghost(payload.piece, payload.x, payload.y, payload.by);
    };
    const onNotice = (payload: { message: string; tone: 'info' | 'error' }): void => {
      store.pushNotice(payload.message, payload.tone);
    };
    /*
     * Le canal se rouvre tout seul, mais c'est une connexion neuve : le salon
     * n'y reconnaît personne, et refuse chaque geste sans qu'on sache pourquoi.
     * Il faut reprendre sa place. Au téléphone c'est l'ordinaire : verrouiller
     * l'écran ou répondre à un message suffit à couper le fil.
     */
    const onConnect = (): void => {
      const { room: assise, playerId } = useStore.getState();
      if (assise === null || loadToken(assise.code) === undefined) {
        store.setConnected(true);
        return;
      }
      const nom = assise.players.find((player) => player.id === playerId)?.name ?? loadName();
      void joinTable(assise.code, nom).finally(() => store.setConnected(true));
    };
    const onDisconnect = (): void => store.setConnected(false);

    socket.on('sync', onSync);
    socket.on('drag', onDrag);
    socket.on('notice', onNotice);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    store.setConnected(socket.connected);

    return () => {
      socket.off('sync', onSync);
      socket.off('drag', onDrag);
      socket.off('notice', onNotice);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  // Reprise au chargement d'un lien de table, si cette machine y a déjà une place.
  useEffect(() => {
    if (code === '' || room !== null) return;
    const name = loadName();
    if (name === '' || loadToken(code) === undefined) return;
    // `joinTable` ouvre le canal au besoin : on n'attend donc pas d'être
    // connecté pour le demander, sans quoi rien ne partirait jamais.
    void joinTable(code, name);
  }, [code, room]);

  const screen =
    room === null ? (
      <Home initialCode={code} />
    ) : room.status === 'lobby' || game === null ? (
      <Lobby room={room} />
    ) : (
      <Table room={room} game={game} />
    );

  const ecran = room === null ? 'accueil' : room.status === 'lobby' || game === null ? 'salon' : 'table';

  return (
    <>
      {/* Le labo, monté une fois pour toute la visite : il ne bouge pas d'un
          écran à l'autre (`decor/Labo.tsx`). */}
      <Labo ecran={ecran} />
      {screen}

      {/* Rien à signaler tant qu'on n'est à aucune table : une alerte de
          connexion sur l'écran d'accueil inquiète pour rien. */}
      {!connected && room !== null && (
        <p className="offline">Connexion perdue — on réessaie…</p>
      )}

      <div className="notices">
        <AnimatePresence>
          {notices.map((notice) => (
            <motion.p
              key={notice.id}
              className={`notice${notice.tone === 'error' ? ' notice--error' : ''}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
            >
              {notice.message}
            </motion.p>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
