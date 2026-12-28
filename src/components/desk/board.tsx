import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { ChessPiece } from "@/components/desk/pieces";
import { kingSquare, needsPromotion, type Arrow } from "@/lib/classroom/desk";

export type BoardTool = "move" | "mark" | "arrow";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

type Drag = {
  from: string;
  type: string;
  color: "w" | "b";
  x: number;
  y: number;
  size: number;
  moved: boolean;
};

export function ChessBoard({
  fen,
  orientation,
  marks,
  arrows,
  lastMove,
  tool,
  arrowFrom,
  canMove,
  onMove,
  onSquare,
}: {
  fen: string;
  orientation: "white" | "black";
  marks: string[];
  arrows: Arrow[];
  lastMove: { from: string; to: string } | null;
  tool: BoardTool;
  arrowFrom: string | null;
  canMove: boolean;
  onMove: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  onSquare: (square: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  useEffect(() => {
    setSelected(null);
    setPromo(null);
  }, [fen]);

  const turn = chess.turn();
  const checkSq = chess.isCheck() ? kingSquare(fen, turn) : null;

  const legalTargets = useMemo(() => {
    if (!selected) return new Map<string, true>();
    const moves = chess.moves({ square: selected as Square, verbose: true });
    return new Map<string, true>(moves.map((m) => [m.to, true]));
  }, [chess, selected]);

  const ranks = orientation === "white" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === "white" ? FILES : [...FILES].reverse();
  const leftFile = files[0];
  const bottomRank = String(ranks[7]);

  function finish(from: string, to: string) {
    if (from === to) {
      setSelected(from);
      return;
    }
    if (needsPromotion(fen, from, to)) {
      setPromo({ from, to });
      setSelected(null);
      return;
    }
    const moves = chess.moves({ square: from as Square, verbose: true });
    if (!moves.some((m) => m.to === to)) {
      const piece = chess.get(to as Square);
      if (piece && piece.color === turn && canMove && tool === "move") setSelected(to);
      else setSelected(null);
      return;
    }
    onMove(from, to);
    setSelected(null);
  }

  function onPointerDown(event: React.PointerEvent, square: string) {
    if (tool !== "move") {
      onSquare(square);
      return;
    }
    if (!canMove) return;
    const piece = chess.get(square as Square);
    if (!piece || piece.color !== turn) {
      if (selected) finish(selected, square);
      return;
    }
    const rect = wrapRef.current?.getBoundingClientRect();
    const size = rect ? rect.width / 8 : 48;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      from: square,
      type: piece.type,
      color: piece.color,
      x: event.clientX,
      y: event.clientY,
      size,
      moved: false,
    });
    setSelected(square);
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6;
    setDrag({ ...drag, x: event.clientX, y: event.clientY, moved });
  }

  function onPointerUp(event: React.PointerEvent) {
    if (!drag) return;
    const from = drag.from;
    const wasDrag = drag.moved;
    setDrag(null);
    if (!wasDrag) {
      setSelected(from);
      return;
    }
    const el = document.elementFromPoint(event.clientX, event.clientY);
    const sq = el?.closest("[data-square]")?.getAttribute("data-square");
    if (sq) finish(from, sq);
  }

  function center(square: string): { x: number; y: number } {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    const x = orientation === "white" ? file : 7 - file;
    const y = orientation === "white" ? 7 - rank : rank;
    return { x: ((x + 0.5) / 8) * 100, y: ((y + 0.5) / 8) * 100 };
  }

  return (
    <div className="relative">
      <div
        ref={wrapRef}
        className="board-frame relative aspect-square w-full touch-none overflow-hidden rounded-desk select-none"
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {ranks.map((rank) =>
            files.map((file) => {
              const square = `${file}${rank}`;
              const piece = chess.get(square as Square);
              const dark = (file.charCodeAt(0) - 97 + rank) % 2 === 1;
              const isLast = lastMove?.from === square || lastMove?.to === square;
              const isMark = marks.includes(square);
              const isSel = selected === square || arrowFrom === square;
              const isCheck = checkSq === square;
              const target = legalTargets.has(square);
              const capture = target && !!piece;
              const hidePiece = drag?.from === square && drag.moved;
              return (
                <button
                  key={square}
                  type="button"
                  data-square={square}
                  aria-label={square}
                  tabIndex={canMove || tool !== "move" ? 0 : -1}
                  className={
                    "relative flex items-center justify-center " +
                    (dark ? "bg-dark-sq" : "bg-light-sq")
                  }
                  onPointerDown={(e) => onPointerDown(e, square)}
                >
                  {isLast ? <span className="absolute inset-0 bg-brass/55" /> : null}
                  {isMark ? <span className="absolute inset-1 rounded-full bg-brass/45" /> : null}
                  {isSel ? <span className="absolute inset-0 bg-brass/40" /> : null}
                  {isCheck ? <span className="absolute inset-0 bg-alert/55" /> : null}
                  {target && !capture ? (
                    <span className="absolute z-10 size-3 rounded-full bg-ink/45 sm:size-4" />
                  ) : null}
                  {capture ? (
                    <span className="absolute inset-1 z-10 rounded-full border-4 border-ink/40" />
                  ) : null}
                  {piece && !hidePiece ? (
                    <span className="relative z-10 block size-full">
                      <ChessPiece type={piece.type} color={piece.color} />
                    </span>
                  ) : null}
                  {file === leftFile ? (
                    <span
                      className={
                        "sq-label absolute top-0.5 left-1 " +
                        (dark ? "text-light-sq/80" : "text-felt-deep")
                      }
                    >
                      {rank}
                    </span>
                  ) : null}
                  {String(rank) === bottomRank ? (
                    <span
                      className={
                        "sq-label absolute right-1 bottom-0.5 " +
                        (dark ? "text-light-sq/80" : "text-felt-deep")
                      }
                    >
                      {file}
                    </span>
                  ) : null}
                </button>
              );
            }),
          )}
        </div>
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100">
          <defs>
            <marker
              id="desk-head"
              markerWidth="4"
              markerHeight="4"
              refX="3.2"
              refY="2"
              orient="auto"
            >
              <path d="M0 0 L4 2 L0 4 z" fill="var(--color-brass)" />
            </marker>
          </defs>
          {arrows.map((arrow) => {
            const a = center(arrow.from);
            const b = center(arrow.to);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const pull = 4.2;
            return (
              <line
                key={`${arrow.from}${arrow.to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x - (dx / len) * pull}
                y2={b.y - (dy / len) * pull}
                stroke="var(--color-brass)"
                strokeWidth="1.5"
                strokeLinecap="round"
                markerEnd="url(#desk-head)"
              />
            );
          })}
        </svg>
        {promo ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/55 p-4">
            <div className="rounded-desk border border-line bg-panel p-3">
              <p className="mb-2 text-center font-display text-lg">Promote the pawn</p>
              <div className="flex gap-2">
                {(["q", "r", "b", "n"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className="size-14 rounded-lg bg-panel-2 p-1 hover:bg-line"
                    aria-label={kind}
                    onClick={() => {
                      onMove(promo.from, promo.to, kind);
                      setPromo(null);
                    }}
                  >
                    <ChessPiece type={kind} color={turn} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {drag?.moved ? (
        <div
          className="pointer-events-none fixed z-30"
          style={{
            width: drag.size,
            height: drag.size,
            left: drag.x - drag.size / 2,
            top: drag.y - drag.size / 2,
          }}
        >
          <ChessPiece type={drag.type} color={drag.color} />
        </div>
      ) : null}
    </div>
  );
}
