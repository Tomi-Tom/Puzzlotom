import { describe, expect, it } from 'vitest';

import { PIECE_COUNTS, type GameView, type PuzzleOptions, type RoomView } from '@puzzlotom/engine';

import { formatDuration, nextPieceCount, summarize } from './summary.js';

function room(players: RoomView['players']): RoomView {
  return {
    code: 'ABCD',
    status: 'finished',
    options: { pieces: 12, rotation: false, preview: true },
    hostId: players[0]?.id ?? '',
    players,
    image: null,
    imageName: null,
    reconnectGraceMs: 60_000,
  };
}

function game(overrides: Partial<GameView>): GameView {
  return {
    options: { pieces: 12, rotation: false, preview: true },
    grid: { cols: 4, rows: 3, cellW: 0.25, cellH: 1 / 3 },
    pieces: [],
    done: 12,
    total: 12,
    startedAt: 1_000,
    finishedAt: null,
    ...overrides,
  };
}

describe('summarize', () => {
  it('rend la durée réelle une fois la partie terminée', () => {
    const result = summarize(room([]), game({ finishedAt: 1_000 + 245_000 }));
    expect(result.durationMs).toBe(245_000);
  });

  it('rend null tant que la partie n’est pas finie', () => {
    const result = summarize(room([]), game({ finishedAt: null }));
    expect(result.durationMs).toBeNull();
  });

  it('classe les joueurs par nombre de pièces posées', () => {
    const players: RoomView['players'] = [
      { id: 'a', name: 'Ana', connected: true, isHost: true, color: '#e8613c', placed: 3 },
      { id: 'b', name: 'Bo', connected: true, isHost: false, color: '#3d8bd4', placed: 9 },
    ];
    const result = summarize(room(players), game({}));
    expect(result.scores.map((s) => s.id)).toEqual(['b', 'a']);
  });
});

describe('formatDuration', () => {
  it('formate en mm:ss', () => {
    expect(formatDuration(245_000)).toBe('4:05');
    expect(formatDuration(59_000)).toBe('0:59');
    expect(formatDuration(3_600_000)).toBe('60:00');
  });
});

describe('nextPieceCount', () => {
  it('monte d’un cran', () => {
    expect(nextPieceCount(PIECE_COUNTS[0] as PuzzleOptions['pieces'])).toBe(PIECE_COUNTS[1]);
  });

  it('reste au dernier cran plutôt que de retomber au premier', () => {
    const last = PIECE_COUNTS[PIECE_COUNTS.length - 1] as PuzzleOptions['pieces'];
    expect(nextPieceCount(last)).toBe(last);
  });
});
