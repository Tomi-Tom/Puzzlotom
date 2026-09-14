/**
 * Le canal, et la seconde qui sépare « je me connecte » de « je suis connecté ».
 *
 * Ce fichier existe pour un défaut vu en production, et que le développement
 * local ne montre pas : l'accueil appelle `ensureConnected()` puis, dans la
 * même expression, `request('room:create', …)`. La connexion, elle, met un
 * aller-retour réseau à s'ouvrir. Un canal qui refuse net toute demande tant
 * qu'il n'est pas ouvert rend donc « Pas de connexion au serveur » à chaque
 * première table — alors que le serveur va très bien.
 *
 * Socket.IO, que ce canal remplace, garde les émissions sous le coude jusqu'à
 * l'ouverture ; le client tout entier est écrit pour cette promesse-là.
 */

import { describe, expect, it } from 'vitest';

import { ACK_TIMEOUT_MS, Channel, type SocketLike, type Timers } from './channel.js';
import { encodeFrame } from './transport.js';

/** Une horloge qu'on avance à la main : aucun test n'attend vraiment. */
function horlogeManuelle(): Timers & { avancer: (ms: number) => void } {
  let maintenant = 0;
  const taches: { at: number; run: () => void; id: number }[] = [];
  let suivant = 1;
  return {
    set: (run, delay) => {
      const id = suivant;
      suivant += 1;
      taches.push({ at: maintenant + delay, run, id });
      return id;
    },
    clear: (handle) => {
      const index = taches.findIndex((tache) => tache.id === handle);
      if (index >= 0) taches.splice(index, 1);
    },
    avancer: (ms) => {
      maintenant += ms;
      for (const tache of taches.filter((entree) => entree.at <= maintenant)) {
        taches.splice(taches.indexOf(tache), 1);
        tache.run();
      }
    },
  };
}

/** Un socket dont on décide soi-même du moment où il s'ouvre. */
function socketDeTest(): { socket: SocketLike; envoyes: string[]; ouvrir: () => void } {
  const envoyes: string[] = [];
  const socket: SocketLike = {
    send: (data) => envoyes.push(data),
    close: () => undefined,
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
  };
  return { socket, envoyes, ouvrir: () => socket.onopen?.() };
}

describe('Channel.request avant l’ouverture', () => {
  it('garde la demande et l’envoie dès que le socket s’ouvre', async () => {
    const { socket, envoyes, ouvrir } = socketDeTest();
    const horloge = horlogeManuelle();
    const canal = new Channel(() => socket, horloge, false);

    canal.connect();
    // Le socket n'est pas encore ouvert : c'est exactement l'instant où
    // `createTable` émet sa demande.
    const reponse = canal.request<{ code: string }>('room:create', { name: 'Tom' });
    expect(envoyes).toHaveLength(0);

    ouvrir();
    expect(envoyes).toHaveLength(1);
    const partie = JSON.parse(envoyes[0] ?? '{}') as { t: string; e: string; id: number };
    expect(partie).toMatchObject({ t: 'req', e: 'room:create' });

    const { id } = partie;
    socket.onmessage?.({
      data: encodeFrame({ t: 'ack', id, r: { ok: true, data: { code: 'ABCD' } } }),
    });

    await expect(reponse).resolves.toEqual({ code: 'ABCD' });
  });

  it('rejette tout de même si l’ouverture n’arrive jamais', async () => {
    const { socket } = socketDeTest();
    const horloge = horlogeManuelle();
    const canal = new Channel(() => socket, horloge, false);

    canal.connect();
    const reponse = canal.request('room:create', {});
    const guette = expect(reponse).rejects.toThrow(/ne répond pas/);

    horloge.avancer(ACK_TIMEOUT_MS + 1);
    await guette;
  });

  it('émet les demandes en attente dans l’ordre où elles sont venues', () => {
    const { socket, envoyes, ouvrir } = socketDeTest();
    const canal = new Channel(() => socket, horlogeManuelle(), false);

    canal.connect();
    void canal.request('room:create', {}).catch(() => undefined);
    void canal.request('room:image', {}).catch(() => undefined);

    ouvrir();

    expect(envoyes.map((brut) => (JSON.parse(brut) as { e: string }).e)).toEqual([
      'room:create',
      'room:image',
    ]);
  });

  /**
   * Une position de glissement, elle, ne se garde pas.
   *
   * Elle n'attend pas de réponse et la suivante arrive vingt fois par seconde :
   * la rejouer une seconde plus tard peindrait une pièce là où plus personne ne
   * la tient. Seules les demandes — celles qui portent une promesse et un délai
   * de garde — méritent d'attendre l'ouverture.
   */
  it('ne garde pas les émissions sans accusé', () => {
    const { socket, envoyes, ouvrir } = socketDeTest();
    const canal = new Channel(() => socket, horlogeManuelle(), false);

    canal.connect();
    canal.emit('game:drag', { piece: 3 });
    ouvrir();

    expect(envoyes).toHaveLength(0);
  });

  it('abandonne les demandes en attente si la connexion tombe avant de s’ouvrir', async () => {
    const { socket, envoyes } = socketDeTest();
    const canal = new Channel(() => socket, horlogeManuelle(), false);

    canal.connect();
    const reponse = canal.request('room:create', {});
    socket.onclose?.();

    await expect(reponse).rejects.toThrow(/Connexion/);
    expect(envoyes).toHaveLength(0);
  });
});
