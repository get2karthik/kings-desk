import { Chess, type Color, type PieceSymbol } from "chess.js";
import {
  START_FEN,
  replay,
  type DeskState,
  type GameResult,
  type HistItem,
  type Score,
} from "./desk.ts";

export const MAX_GAMES = 30;
/** Finished games that keep their moves, so they can still be reviewed. */
export const REVIEWABLE_GAMES = 6;

/** How the moves themselves ended the game, or null. Replays so repetition counts. */
export function naturalResult(
  rootFen: string,
  history: HistItem[],
): { result: GameResult; reason: string } | null {
  try {
    const chess = new Chess(rootFen);
    for (const item of history) chess.move(item.san);
    if (chess.isCheckmate()) {
      return { result: chess.turn() === "w" ? "0-1" : "1-0", reason: "Checkmate" };
    }
    if (chess.isStalemate()) return { result: "1/2-1/2", reason: "Stalemate" };
    if (chess.isThreefoldRepetition()) return { result: "1/2-1/2", reason: "Threefold repetition" };
    if (chess.isInsufficientMaterial()) {
      return { result: "1/2-1/2", reason: "Insufficient material" };
    }
    if (chess.isDraw()) return { result: "1/2-1/2", reason: "Fifty-move rule" };
  } catch {
    return null;
  }
  return null;
}

/** Points for [coach, student]. */
export function tally(score: Score): [number, number] {
  const points: [number, number] = [...score.carried];
  for (const game of score.games) {
    const [white, black] = pointsFor(game.result);
    points[game.whiteSeat] += white;
    points[game.whiteSeat === 0 ? 1 : 0] += black;
  }
  return points;
}

function pointsFor(result: GameResult): [number, number] {
  if (result === "1-0") return [1, 0];
  if (result === "0-1") return [0, 1];
  return [0.5, 0.5];
}

export function formatPoints(points: number): string {
  const whole = Math.floor(points);
  if (points === whole) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}

/** Close the game on the board. Only games from the starting position score. */
export function endGame(desk: DeskState, result: GameResult, reason: string): DeskState {
  if (desk.score.ended) return desk;
  const counted = desk.rootFen === START_FEN && desk.history.length > 0;
  const score: Score = { ...desk.score, ended: { result, reason, counted } };
  if (counted) {
    const games = [
      ...score.games,
      {
        whiteSeat: score.whiteSeat,
        result,
        reason,
        moves: desk.history.map((item) => item.san).join(" "),
      },
    ];
    let carried = score.carried;
    if (games.length > MAX_GAMES) {
      carried = tally({ ...score, games: games.slice(0, games.length - MAX_GAMES) });
    }
    score.carried = carried;
    score.games = games
      .slice(-MAX_GAMES)
      .map((game, i, all) => (i < all.length - REVIEWABLE_GAMES ? { ...game, moves: "" } : game));
  }
  return { ...desk, score };
}

/** Step back once: reopen a resigned game, or take back the last move. */
export function undoStep(desk: DeskState): DeskState {
  const { ended } = desk.score;
  const score: Score = ended
    ? {
        ...desk.score,
        ended: null,
        games: ended.counted ? desk.score.games.slice(0, -1) : desk.score.games,
      }
    : desk.score;
  if (ended && !naturalResult(desk.rootFen, desk.history)) return { ...desk, score };
  if (desk.history.length === 0) return { ...desk, score };
  const history = desk.history.slice(0, -1);
  return { ...desk, score, history, fen: replay(desk.rootFen, history) };
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Pieces each side has captured, plus White's material lead in pawns. */
export function material(rootFen: string, history: HistItem[]) {
  const captured: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  let lead = 0;
  try {
    const chess = new Chess(rootFen);
    for (const item of history) {
      const move = chess.move(item.san);
      if (move.captured) captured[move.color].push(move.captured);
    }
    for (const row of chess.board()) {
      for (const piece of row) {
        if (piece) lead += piece.color === "w" ? VALUE[piece.type] : -VALUE[piece.type];
      }
    }
  } catch {
    return { captured, lead: 0 };
  }
  const order = (a: PieceSymbol, b: PieceSymbol) => VALUE[b] - VALUE[a] || a.localeCompare(b);
  captured.w.sort(order);
  captured.b.sort(order);
  return { captured, lead };
}
