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
      store.applySync(payload.room, payload.game);
    };
    const onDrag = (payload: DragPayload): void => {
      store.ghost(payload.piece, payload.x, payload.y, payload.by);
    };
    const onNotice = (payload: { message: string; tone: 'info' | 'error' }): void => {
      store.pushNotice(payload.message, payload.tone);
    };
    const onConnect = (): void => store.setConnected(true);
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

  return (
    <>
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
