import { Chess } from "chess.js";

/** Engine verdict on one position, always from White's side. */
export type Evaluation = {
  /** Centipawns, or null when the engine sees a forced mate. */
  cp: number | null;
  /** Moves to mate: positive when White mates. 0 when mate is on the board. */
  mate: number | null;
  /** Who has already won, when `mate` is 0. */
  winner?: "w" | "b";
  depth: number;
  /** Best line in UCI notation. */
  pv: string[];
};

export type Verdict = "best" | "good" | "inaccuracy" | "mistake" | "blunder";

export type Ply = {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: "w" | "b";
  fen: string;
};

export type ReviewedMove = Ply & {
  verdict: Verdict;
  accuracy: number;
  /** Winning chance given away, in percentage points. */
  loss: number;
  bestSan: string | null;
};

export type ReviewGame = { rootFen: string; plies: Ply[] };

export function buildGame(rootFen: string, sans: string[]): ReviewGame {
  const chess = new Chess(rootFen);
  const plies = sans.map((san) => {
    const move = chess.move(san);
    return {
      san: move.san,
      uci: move.lan,
      from: move.from,
      to: move.to,
      color: move.color,
      fen: chess.fen(),
    };
  });
  return { rootFen, plies };
}

export function fenAt(game: ReviewGame, ply: number): string {
  return ply === 0 ? game.rootFen : game.plies[ply - 1].fen;
}

/** Parse one UCI `info` line. Skips bounds, side lines and lines without a score. */
export function parseInfo(line: string, turn: "w" | "b"): Evaluation | null {
  if (!line.startsWith("info ") || /\b(lower|upper)bound\b/.test(line)) return null;
  const rank = /\bmultipv (\d+)/.exec(line);
  if (rank && rank[1] !== "1") return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pv = /\bpv (.+)$/.exec(line);
  if (!score || !pv) return null;
  const value = Number(score[2]) * (turn === "w" ? 1 : -1);
  return {
    cp: score[1] === "cp" ? value : null,
    mate: score[1] === "mate" ? value : null,
    depth: Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0),
    pv: pv[1].trim().split(/\s+/),
  };
}

/** A finished position needs no engine. */
export function terminalEvaluation(fen: string): Evaluation | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return { cp: null, mate: 0, winner: chess.turn() === "w" ? "b" : "w", depth: 0, pv: [] };
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial())
    return { cp: 0, mate: null, depth: 0, pv: [] };
  return null;
}

/** White's winning chances, 0 to 100, using Lichess's published curve. */
export function winChance(e: Evaluation): number {
  if (e.mate === 0) return e.winner === "w" ? 100 : 0;
  const cp =
    e.mate !== null ? Math.sign(e.mate) * 1000 : Math.max(-1000, Math.min(1000, e.cp ?? 0));
  return 100 / (1 + Math.exp(-0.00368208 * cp));
}

export function judge(
  ply: Ply,
  before: Evaluation,
  after: Evaluation,
  fenBefore: string,
): ReviewedMove {
  const side = ply.color === "w" ? 1 : -1;
  const isBest = before.pv[0] === ply.uci || (after.mate === 0 && after.winner === ply.color);
  const loss = isBest ? 0 : Math.max(0, (winChance(before) - winChance(after)) * side);
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  const verdict: Verdict = isBest
    ? "best"
    : loss >= 15
      ? "blunder"
      : loss >= 10
        ? "mistake"
        : loss >= 5
          ? "inaccuracy"
          : "good";
  return {
    ...ply,
    verdict,
    accuracy,
    loss,
    bestSan: lineToSan(fenBefore, before.pv, 1)[0] ?? null,
  };
}

export function lineToSan(fen: string, pv: string[], max = 8): string[] {
  const out: string[] = [];
  const chess = new Chess(fen);
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** "12. Nf3 d5 13. c4", numbered from the position's own move counter. */
export function numberedLine(fen: string, sans: string[]): string {
  const parts = fen.split(" ");
  let white = parts[1] === "w";
  let n = Number(parts[5]) || 1;
  return sans
    .map((san, i) => {
      const label = white ? `${n}. ` : i === 0 ? `${n}… ` : "";
      if (!white) n += 1;
      white = !white;
      return label + san;
    })
    .join(" ");
}

export function formatEval(e: Evaluation | null | undefined): string {
  if (!e) return "…";
  if (e.mate === 0) return e.winner === "w" ? "1-0" : "0-1";
  if (e.mate !== null) return `${e.mate > 0 ? "+" : "−"}M${Math.abs(e.mate)}`;
  const pawns = (e.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return "0.0";
  return `${pawns > 0 ? "+" : "−"}${Math.abs(pawns).toFixed(1)}`;
}

export function summarise(moves: (ReviewedMove | null)[], color: "w" | "b") {
  const own = moves.filter((m): m is ReviewedMove => m?.color === color);
  const count = (v: Verdict) => own.filter((m) => m.verdict === v).length;
  return {
    accuracy: own.length ? own.reduce((sum, m) => sum + m.accuracy, 0) / own.length : null,
    best: count("best"),
    inaccuracy: count("inaccuracy"),
    mistake: count("mistake"),
    blunder: count("blunder"),
  };
}
