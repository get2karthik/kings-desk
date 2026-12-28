import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  SearchX,
} from "lucide-react";
import { ChessBoard } from "@/components/desk/board";
import {
  buildGame,
  fenAt,
  formatEval,
  lineToSan,
  numberedLine,
  summarise,
  winChance,
  type Verdict,
} from "@/lib/review/analysis";
import { previewApi } from "@/lib/preview-api";
import { ENGINES, LEVELS, type EngineId, type LevelId } from "@/lib/review/engine";
import { useGameReview } from "@/lib/review/use-game-review";

export type ReviewTarget = {
  rootFen: string;
  sans: string[];
  white: string;
  black: string;
  result: string;
};

const VERDICT: Record<Verdict, { mark: string; text: string; tone: string }> = {
  best: { mark: "", text: "the engine's first choice", tone: "text-best" },
  good: { mark: "", text: "a good move", tone: "text-ivory" },
  inaccuracy: { mark: "?!", text: "an inaccuracy", tone: "text-inaccuracy" },
  mistake: { mark: "?", text: "a mistake", tone: "text-mistake" },
  blunder: { mark: "??", text: "a blunder", tone: "text-blunder" },
};
const DOT: Partial<Record<Verdict, string>> = {
  inaccuracy: "var(--color-inaccuracy)",
  mistake: "var(--color-mistake)",
  blunder: "var(--color-blunder)",
};
const isError = (verdict?: Verdict) => verdict === "mistake" || verdict === "blunder";

export function GameReview({
  target,
  orientation,
  panelHost,
  liveMoved,
  onClose,
}: {
  target: ReviewTarget;
  orientation: "white" | "black";
  /** Sidebar element for the engine panel, so the voice call stays mounted beside it. */
  panelHost: HTMLElement | null;
  liveMoved: boolean;
  onClose: () => void;
}) {
  const [engineId, setEngineId] = useState<EngineId>("stockfish");
  const [levelId, setLevelId] = useState<LevelId>("quick");
  const [ply, setPly] = useState(0);
  const game = useMemo(() => buildGame(target.rootFen, target.sans), [target]);
  const { evals, moves, done, total, finished, error, retry } = useGameReview(
    game,
    engineId,
    levelId,
  );
  const last = game.plies.length;
  const engineName = ENGINES.find((item) => item.id === engineId)?.name ?? "";

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const el = event.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [role=radiogroup]")) return;
      if (event.key === "ArrowLeft") setPly((n) => Math.max(0, n - 1));
      else if (event.key === "ArrowRight") setPly((n) => Math.min(last, n + 1));
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  const fen = fenAt(game, ply);
  const current = ply > 0 ? game.plies[ply - 1] : null;
  const reviewed = ply > 0 ? moves[ply - 1] : null;
  const evaluation = evals[ply] ?? null;
  const best = evaluation?.pv[0];
  const line = useMemo(
    () => (evaluation?.pv.length ? numberedLine(fen, lineToSan(fen, evaluation.pv)) : ""),
    [evaluation, fen],
  );
  const nextError = moves.findIndex((move, i) => i >= ply && isError(move?.verdict));
  const chance = evaluation ? winChance(evaluation) : 50;
  const whiteAtBottom = orientation === "white";

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-2xl">Game review</h1>
          <p className="text-sm text-muted">
            {target.white} (White) against {target.black} (Black). {target.result} Only you see this
            review.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brass px-4 text-sm font-semibold text-ink"
        >
          <ArrowLeft className="size-4" /> Back to the board
        </button>
      </div>
      {liveMoved ? (
        <p
          role="status"
          className="mb-3 rounded-lg border border-brass/60 bg-panel px-3 py-2 text-sm"
        >
          The shared board has changed since you opened this review.
        </p>
      ) : null}

      <div className="board-fit flex gap-2">
        <div
          role="img"
          aria-label={`Evaluation ${formatEval(evaluation)}`}
          className="relative w-9 shrink-0 overflow-hidden rounded-lg border border-line bg-ink"
        >
          <span
            className={
              "desk-motion absolute inset-x-0 bg-ivory transition-[height] duration-300 " +
              (whiteAtBottom ? "bottom-0" : "top-0")
            }
            style={{ height: `${chance}%` }}
          />
          <span
            className={
              "absolute inset-x-0 text-center text-xs font-semibold tabular-nums " +
              (chance >= 50 === whiteAtBottom ? "bottom-1 " : "top-1 ") +
              (chance >= 50 ? "text-ink" : "text-ivory")
            }
          >
            {formatEval(evaluation)}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <ChessBoard
            fen={fen}
            orientation={orientation}
            marks={[]}
            arrows={best ? [{ from: best.slice(0, 2), to: best.slice(2, 4) }] : []}
            lastMove={current}
            tool="move"
            arrowFrom={null}
            canMove={false}
            onMove={() => {}}
            onSquare={() => {}}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Step label="First position" onClick={() => setPly(0)} disabled={ply === 0}>
          <ChevronFirst className="size-5" />
        </Step>
        <Step label="Previous move" onClick={() => setPly(ply - 1)} disabled={ply === 0}>
          <ChevronLeft className="size-5" />
        </Step>
        <Step label="Next move" onClick={() => setPly(ply + 1)} disabled={ply === last}>
          <ChevronRight className="size-5" />
        </Step>
        <Step label="Last position" onClick={() => setPly(last)} disabled={ply === last}>
          <ChevronLast className="size-5" />
        </Step>
        <button
          type="button"
          onClick={() => setPly(nextError + 1)}
          disabled={nextError < 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-sm font-semibold disabled:opacity-40"
        >
          <SearchX className="size-4" /> Next mistake
        </button>
      </div>

      <div
        className="mt-3 min-h-24 rounded-desk border border-line bg-panel px-4 py-3"
        aria-live="polite"
      >
        {current ? (
          <p>
            <span className="font-semibold">
              {numberedLine(fenAt(game, ply - 1), [current.san])}
            </span>{" "}
            {reviewed ? (
              <span className={VERDICT[reviewed.verdict].tone}>
                is {VERDICT[reviewed.verdict].text}.
              </span>
            ) : (
              <span className="text-muted">is waiting for the engine.</span>
            )}{" "}
            {reviewed &&
            reviewed.verdict !== "best" &&
            reviewed.verdict !== "good" &&
            reviewed.bestSan ? (
              <button
                type="button"
                className="text-brass underline underline-offset-2"
                onClick={() => setPly(ply - 1)}
              >
                {reviewed.bestSan} was better. Show me
              </button>
            ) : null}
          </p>
        ) : (
          <p>Before the first move.</p>
        )}
        {line ? (
          <p className="mt-1 text-sm text-muted">
            Arrow shows the best move now: <span className="text-ivory">{line}</span>
          </p>
        ) : null}
      </div>

      {panelHost
        ? createPortal(
            <section className="rounded-desk border border-line bg-panel p-4">
              <h2 className="font-display text-xl">Engine</h2>
              <Choice label="Engine" options={ENGINES} value={engineId} onChange={setEngineId} />
              <p className="mt-2 text-xs text-muted">
                {ENGINES.find((item) => item.id === engineId)?.blurb}
              </p>
              <Choice label="Depth" options={LEVELS} value={levelId} onChange={setLevelId} />
              {error ? (
                <div role="alert" className="mt-3 rounded-lg border border-alert/60 p-3 text-sm">
                  <p>{error}</p>
                  <button
                    type="button"
                    onClick={retry}
                    className="mt-1 min-h-11 font-semibold text-brass"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-muted" data-testid="review-progress">
                    {finished
                      ? `${engineName} checked all ${last} moves.`
                      : `Checking position ${done + 1} of ${total}…`}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink">
                    <div
                      className="desk-motion h-full bg-brass transition-[width] duration-200"
                      style={{ width: `${(done / total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              <Graph evals={evals} moves={moves} ply={ply} onPick={setPly} />
              <Totals moves={moves} white={target.white} black={target.black} finished={finished} />
              <MoveList game={game} moves={moves} ply={ply} onPick={setPly} />
              <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
                Uses{" "}
                <a
                  href="https://github.com/nmrugg/stockfish.js/tree/v19.0.2"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-ivory"
                >
                  Stockfish
                </a>{" "}
                (
                <a
                  href={previewApi("/engines/STOCKFISH-COPYING.txt")}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-ivory"
                >
                  GPL-3.0
                </a>
                ) and{" "}
                <a
                  href="https://github.com/op12no2/lozza/releases/tag/v12.0"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-ivory"
                >
                  Lozza
                </a>
                .
              </p>
            </section>,
            panelHost,
          )
        : null}
    </>
  );
}

function Step({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-11 place-items-center rounded-full border border-line bg-panel disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-ink p-1"
    >
      {options.map((option) => (
        <label
          key={option.id}
          className={
            "grid min-h-10 cursor-pointer place-items-center rounded-lg px-2 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-brass " +
            (option.id === value ? "bg-panel-2 text-ivory" : "text-muted")
          }
        >
          <input
            type="radio"
            name={label}
            className="sr-only"
            checked={option.id === value}
            onChange={() => onChange(option.id)}
          />
          {option.name}
        </label>
      ))}
    </div>
  );
}

type Review = ReturnType<typeof useGameReview>;

function Graph({
  evals,
  moves,
  ply,
  onPick,
}: Pick<Review, "evals" | "moves"> & { ply: number; onPick: (ply: number) => void }) {
  const last = Math.max(1, moves.length);
  const x = (i: number) => (i / last) * 300;
  const y = (i: number) => 80 - (winChance(evals[i]!) / 100) * 80;
  const known = evals.findIndex((e) => !e);
  const count = known < 0 ? evals.length : known;
  const points = Array.from({ length: count }, (_, i) => `${x(i)},${y(i)}`).join(" ");
  return (
    <div className="mt-4">
      <p className="text-xs text-muted">White's winning chances</p>
      <svg
        viewBox="0 0 300 80"
        preserveAspectRatio="none"
        className="mt-1 h-20 w-full cursor-pointer rounded-lg bg-ink"
        aria-hidden
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          onPick(Math.round(((event.clientX - rect.left) / rect.width) * moves.length));
        }}
      >
        {count > 1 ? (
          <polygon
            points={`0,80 ${points} ${x(count - 1)},80`}
            fill="var(--color-ivory)"
            opacity="0.85"
          />
        ) : null}
        <line
          x1="0"
          x2="300"
          y1="40"
          y2="40"
          stroke="var(--color-muted)"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        {moves.map((move, i) =>
          move && isError(move.verdict) ? (
            <line
              key={i}
              x1={x(i + 1)}
              x2={x(i + 1)}
              y1={y(i + 1)}
              y2={y(i + 1)}
              stroke={DOT[move.verdict]}
              strokeWidth="9"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null,
        )}
        <line
          x1={x(ply)}
          x2={x(ply)}
          y1="0"
          y2="80"
          stroke="var(--color-brass)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function Totals({
  moves,
  white,
  black,
  finished,
}: Pick<Review, "moves" | "finished"> & { white: string; black: string }) {
  const sides = [summarise(moves, "w"), summarise(moves, "b")];
  const rows = [
    {
      label: "Accuracy",
      values: sides.map((s) =>
        finished && s.accuracy !== null ? `${Math.round(s.accuracy)}%` : "…",
      ),
    },
    { label: "Best moves", values: sides.map((s) => s.best) },
    { label: "Inaccuracies", values: sides.map((s) => s.inaccuracy) },
    { label: "Mistakes", values: sides.map((s) => s.mistake) },
    { label: "Blunders", values: sides.map((s) => s.blunder) },
  ];
  return (
    <table className="mt-4 w-full table-fixed text-sm tabular-nums">
      <thead>
        <tr className="text-muted">
          <th className="w-2/5 text-left font-normal" />
          <th className="truncate pb-1 pl-2 text-right font-semibold">{white}</th>
          <th className="truncate pb-1 pl-2 text-right font-semibold">{black}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-t border-line">
            <th className="py-1.5 text-left font-normal text-muted">{row.label}</th>
            <td className="text-right">{row.values[0]}</td>
            <td className="text-right">{row.values[1]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MoveList({
  game,
  moves,
  ply,
  onPick,
}: Pick<Review, "moves"> & {
  game: ReturnType<typeof buildGame>;
  ply: number;
  onPick: (ply: number) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Scroll the list itself; scrollIntoView would also move the page.
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2;
    }
  }, [ply]);

  const [, side, , , , number] = game.rootFen.split(" ");
  const offset = side === "b" ? 1 : 0;
  const rows: (number | null)[][] = [];
  game.plies.forEach((_, i) => {
    const slot = i + offset;
    (rows[Math.floor(slot / 2)] ??= [null, null])[slot % 2] = i;
  });
  return (
    <ol ref={listRef} className="mt-4 max-h-64 overflow-auto border-t border-line pt-2 text-sm">
      {rows.map((row, r) => (
        <li key={r} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-1">
          <span className="text-muted tabular-nums">{(Number(number) || 1) + r}.</span>
          {row.map((i, slot) =>
            i === null ? (
              <span key={slot} className="px-2 text-muted">
                {slot === 0 ? "…" : ""}
              </span>
            ) : (
              <button
                key={slot}
                type="button"
                aria-current={ply === i + 1 ? "step" : undefined}
                onClick={() => onPick(i + 1)}
                className={
                  "min-h-9 rounded-md px-2 text-left font-semibold " +
                  (ply === i + 1 ? "bg-line " : "hover:bg-panel-2 ") +
                  (moves[i] ? VERDICT[moves[i].verdict].tone : "text-muted")
                }
              >
                {game.plies[i].san}
                {moves[i] ? VERDICT[moves[i].verdict].mark : ""}
              </button>
            ),
          )}
        </li>
      ))}
    </ol>
  );
}
