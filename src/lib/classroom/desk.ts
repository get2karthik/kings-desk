import { Chess, type Square } from "chess.js";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export type HistItem = { san: string; from: string; to: string };
export type Arrow = { from: string; to: string };

/** Seat 0 is the coach, seat 1 the student. Colours can swap between games. */
export type Seat = 0 | 1;
export type GameResult = "1-0" | "0-1" | "1/2-1/2";
export type FinishedGame = {
  whiteSeat: Seat;
  result: GameResult;
  reason: string;
  /** SAN moves joined by spaces. Dropped from older games to keep the shared state small. */
  moves: string;
};
export type Score = {
  names: [string, string];
  whiteSeat: Seat;
  games: FinishedGame[];
  /** Points from games trimmed off the front of `games`. */
  carried: [number, number];
  /** How the game on the board ended, or null while it is being played. */
  ended: { result: GameResult; reason: string; counted: boolean } | null;
};

export const EMPTY_SCORE: Score = {
  names: ["", ""],
  whiteSeat: 0,
  games: [],
  carried: [0, 0],
  ended: null,
};

export type DeskState = {
  fen: string;
  /** Position the move list replays from (start, or a loaded lesson). */
  rootFen: string;
  history: HistItem[];
  marks: string[];
  arrows: Arrow[];
  note: string;
  updatedBy: string;
  score: Score;
};

export const EMPTY_DESK: DeskState = {
  fen: START_FEN,
  rootFen: START_FEN,
  history: [],
  marks: [],
  arrows: [],
  note: "",
  updatedBy: "",
  score: EMPTY_SCORE,
};

export type DeskTone = "move" | "check" | "over";

export function deskStatus(fen: string): { label: string; over: boolean; tone: DeskTone } {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { label: "This position could not be read.", over: true, tone: "over" };
  }
  const side = chess.turn() === "w" ? "White" : "Black";
  const other = chess.turn() === "w" ? "Black" : "White";
  if (chess.isCheckmate()) return { label: `Checkmate. ${other} wins.`, over: true, tone: "over" };
  if (chess.isStalemate())
    return { label: "Stalemate. The game is a draw.", over: true, tone: "over" };
  if (chess.isThreefoldRepetition()) {
    return { label: "Draw by threefold repetition.", over: true, tone: "over" };
  }
  if (chess.isInsufficientMaterial()) {
    return { label: "Draw by insufficient material.", over: true, tone: "over" };
  }
  if (chess.isDraw()) return { label: "The game is a draw.", over: true, tone: "over" };
  if (chess.isCheck()) return { label: `${side} is in check.`, over: false, tone: "check" };
  return { label: `${side} to move.`, over: false, tone: "move" };
}

export function kingSquare(fen: string, color: "w" | "b"): string | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = board[r][f];
      if (piece && piece.type === "k" && piece.color === color) {
        return `${"abcdefgh"[f]}${8 - r}`;
      }
    }
  }
  return null;
}

export function replay(rootFen: string, history: HistItem[]): string {
  try {
    const chess = new Chess(rootFen);
    for (const item of history) {
      const move = chess.move(item.san);
      if (!move) break;
    }
    return chess.fen();
  } catch {
    return rootFen;
  }
}

/** Apply one legal move. Promotion defaults to queen when omitted. */
export type PlayedMove = { fen: string; san: string; from: string; to: string };

export function playMove(
  fen: string,
  from: string,
  to: string,
  promotion: "q" | "r" | "b" | "n" = "q",
): PlayedMove | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  try {
    const move = chess.move({ from: from as Square, to: to as Square, promotion });
    if (!move) return null;
    return { fen: chess.fen(), san: move.san, from: move.from, to: move.to };
  } catch {
    return null;
  }
}

export function needsPromotion(fen: string, from: string, to: string): boolean {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return false;
  }
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== "p") return false;
  if (to[1] !== "8" && to[1] !== "1") return false;
  return chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to);
}

const ROOM_RE = /^[a-z0-9]{4,12}$/;

export function isRoomCode(value: string): boolean {
  return ROOM_RE.test(value);
}

export function makeRoomCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export type Lesson = { id: string; title: string; blurb: string; fen: string };

export const LESSONS: Lesson[] = [
  {
    id: "start",
    title: "Starting position",
    blurb: "Before the first move. Name the centre, then e4 or d4.",
    fen: START_FEN,
  },
  {
    id: "italian",
    title: "Italian Game",
    blurb: "The bishop on c4 looks straight at the weak f7 pawn.",
    fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
  },
  {
    id: "lopez",
    title: "Ruy Lopez",
    blurb: "Bb5 pressures the knight that defends e5.",
    fen: "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
  },
  {
    id: "scholar",
    title: "Scholar's mate",
    blurb: "White mates in one move. Find the queen check on f7.",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
  },
  {
    id: "pin",
    title: "The pin",
    blurb: "The knight on f6 cannot move without exposing the queen.",
    fen: "rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq - 3 4",
  },
  {
    id: "fork",
    title: "Knight fork",
    blurb: "White to move. One knight jump attacks the king and the rook.",
    fen: "r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1",
  },
  {
    id: "back-rank",
    title: "Back rank",
    blurb: "White to move. The king on g8 is boxed in by its own pawns.",
    fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
  },
  {
    id: "smothered",
    title: "Smothered mate",
    blurb: "The king has no square. Its own rook and pawns close the cage.",
    fen: "6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1",
  },
  {
    id: "opposition",
    title: "King opposition",
    blurb: "Whoever steps aside gives the other king the way forward.",
    fen: "8/8/8/4k3/4P3/4K3/8/8 w - - 0 1",
  },
];
