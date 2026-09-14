/**
 * La taille des messages que le client accepte de lire.
 *
 * Défaut vu en production, que le développement local ne montre pas : le
 * cadrage du canal refuse **avant analyse** tout message de plus de 16 Kio
 * (`MAX_FRAME_BYTES`, `transport.ts`), et ce refus est silencieux — un message
 * illisible ne doit ni casser la partie ni faire tomber la connexion. Le
 * serveur autonome et le Worker relèvent tous deux cette limite ; le client,
 * lui, ne la relevait pas.
 *
 * Or le seul message lourd du jeu est celui qui compte : le `sync` qui porte
 * l'image de la table. En développement, le client passe par Socket.IO, qui ne
 * connaît pas ce cadrage — rien ne se voit. En production il passe par le
 * canal natif, et l'image n'arrive jamais : pas d'aperçu au salon, et la
 * partie ne démarre pas.
 */

import { MAX_IMAGE_BYTES, decodeServerFrame, encodeFrame } from '@puzzlotom/engine';
import { describe, expect, it } from 'vitest';

describe('le cadrage du canal, côté client', () => {
  it('accepte un sync qui porte une image', async () => {
    // Le module est importé pour son effet de bord : c'est lui qui règle la
    // limite, au même endroit que la connexion.
    await import('./socket.js');

    const image = `data:image/webp;base64,${'A'.repeat(200_000)}`;
    const gros = encodeFrame({ t: 'ev', e: 'sync', d: { room: { image } } });

    expect(gros.length).toBeGreaterThan(16 * 1024);
    expect(gros.length).toBeLessThan(MAX_IMAGE_BYTES);
    expect(decodeServerFrame(gros)).not.toBeNull();
  });
});
