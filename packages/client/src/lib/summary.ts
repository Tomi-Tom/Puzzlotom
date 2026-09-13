import { PIECE_COUNTS, type GameView, type PuzzleOptions, type RoomView } from '@puzzlotom/engine';

export interface PlayerScore {
  id: string;
  name: string;
  color: string;
  placed: number;
}

export interface EndSummary {
  /** `null` tant que la partie n'est pas terminée. */
  durationMs: number | null;
  scores: PlayerScore[];
}

/** Traduit l'état réseau en ce que l'écran de fin doit afficher. Pur, sans DOM. */
export function summarize(room: RoomView, game: GameView): EndSummary {
  const durationMs = game.finishedAt === null ? null : game.finishedAt - game.startedAt;
  const scores = [...room.players]
    .sort((a, b) => b.placed - a.placed)
    .map((player) => ({ id: player.id, name: player.name, color: player.color, placed: player.placed }));
  return { durationMs, scores };
}

/** `mm:ss`, pour un chronomètre qu'on affiche une fois, pas qu'on regarde tourner. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Le cran au-dessus, pour « même image, plus de pièces ».
 *
 * Au dernier cran, on reste au dernier cran : la fin de partie ne propose pas
 * une revanche qui serait exactement la même que celle qu'on vient de finir,
 * mais elle ne refuse pas non plus de rejouer.
 */
export function nextPieceCount(current: PuzzleOptions['pieces']): PuzzleOptions['pieces'] {
  const index = PIECE_COUNTS.indexOf(current);
  return PIECE_COUNTS[Math.min(index + 1, PIECE_COUNTS.length - 1)] ?? current;
}
