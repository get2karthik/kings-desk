import { useState } from "react";
import { ArrowLeftRight, Flag, Handshake, LineChart, RotateCcw } from "lucide-react";
import { ChessPiece } from "@/components/desk/pieces";
import type { DeskState, GameResult, Seat } from "@/lib/classroom/desk";
import { formatPoints, material, tally } from "@/lib/classroom/score";

const ACTION =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel-2 px-3 text-sm font-semibold text-ivory disabled:opacity-40";

export function Scoreboard({
  desk,
  names,
  turn,
  over,
  isCoach,
  onEnd,
  onSwap,
  onNext,
  onReset,
  onReview,
}: {
  desk: DeskState;
  names: [string, string];
  turn: "w" | "b";
  over: boolean;
  isCoach: boolean;
  onEnd: (result: GameResult, reason: string) => void;
  onSwap: () => void;
  onNext: () => void;
  onReset: () => void;
  onReview: () => void;
}) {
  const [ending, setEnding] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const { score, history } = desk;
  const points = tally(score);
  const { captured, lead } = material(desk.rootFen, history);
  const whiteName = names[score.whiteSeat];
  const blackName = names[score.whiteSeat === 0 ? 1 : 0];
  const started = history.length > 0;
  const playing = started && !over;

  function end(result: GameResult, reason: string) {
    setEnding(false);
    onEnd(result, reason);
  }

  return (
    <section
      aria-label="Scoreboard"
      className="mb-4 overflow-hidden rounded-desk border border-line bg-panel"
    >
      <div className="grid sm:grid-cols-2">
        {([0, 1] as const).map((seat: Seat) => {
          const color = score.whiteSeat === seat ? "w" : "b";
          const taken = captured[color];
          const ahead = color === "w" ? lead : -lead;
          const toMove = !over && turn === color;
          return (
            <div
              key={seat}
              data-testid={`seat-${seat}`}
              className={
                "flex items-center gap-3 px-3 py-2 " +
                (seat === 1 ? "border-t border-line sm:border-t-0 sm:border-l" : "")
              }
            >
              <span className="size-12 shrink-0 rounded-lg bg-dark-sq p-0.5">
                <ChessPiece type="k" color={color} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="truncate font-semibold text-ivory">{names[seat]}</span>
                  {toMove ? (
                    <span className="shrink-0 rounded-full bg-brass px-2 py-0.5 text-xs font-semibold text-ink">
                      To move
                    </span>
                  ) : null}
                </p>
                <p className="flex h-6 items-center">
                  <span className="sr-only">
                    {color === "w" ? "White" : "Black"}, {taken.length} captured
                  </span>
                  {taken.length === 0 ? (
                    <span className="text-xs text-muted" aria-hidden>
                      {color === "w" ? "White" : "Black"}
                    </span>
                  ) : (
                    taken.map((type, i) => (
                      <span key={i} aria-hidden className="-mr-2.5 size-6 shrink-0">
                        <ChessPiece type={type} color={color === "w" ? "b" : "w"} />
                      </span>
                    ))
                  )}
                  {ahead > 0 ? (
                    <span className="ml-4 text-xs font-semibold text-brass">+{ahead}</span>
                  ) : null}
                </p>
              </div>
              <span
                data-testid={`points-${seat}`}
                className="min-w-10 text-right font-display text-4xl text-ivory tabular-nums"
              >
                {formatPoints(points[seat])}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
        {ending && playing ? (
          <>
            <button type="button" className={ACTION} onClick={() => end("0-1", "Resignation")}>
              <Flag className="size-4" /> {whiteName} (White) resigns
            </button>
            <button type="button" className={ACTION} onClick={() => end("1-0", "Resignation")}>
              <Flag className="size-4" /> {blackName} (Black) resigns
            </button>
            <button type="button" className={ACTION} onClick={() => end("1/2-1/2", "Draw agreed")}>
              <Handshake className="size-4" /> Draw agreed
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-sm text-muted"
              onClick={() => setEnding(false)}
            >
              Keep playing
            </button>
          </>
        ) : (
          <>
            {started ? (
              <button
                type="button"
                onClick={onReview}
                className={
                  over
                    ? "inline-flex min-h-11 items-center gap-2 rounded-full bg-brass px-4 text-sm font-semibold text-ink"
                    : ACTION
                }
              >
                <LineChart className="size-4" /> Review game
              </button>
            ) : null}
            {playing ? (
              <button type="button" className={ACTION} onClick={() => setEnding(true)}>
                <Flag className="size-4" /> End game
              </button>
            ) : null}
            {over && isCoach ? (
              <button type="button" className={ACTION} onClick={onNext}>
                <ArrowLeftRight className="size-4" /> Next game, swap colours
              </button>
            ) : null}
            {!started && !over ? (
              <button type="button" className={ACTION} onClick={onSwap}>
                <ArrowLeftRight className="size-4" /> Swap colours
              </button>
            ) : null}
            {isCoach && (points[0] > 0 || points[1] > 0) ? (
              <button
                type="button"
                className={ACTION}
                onBlur={() => setResetArmed(false)}
                onClick={() => {
                  if (resetArmed) onReset();
                  setResetArmed(!resetArmed);
                }}
              >
                <RotateCcw className="size-4" />{" "}
                {resetArmed ? "Clear every result?" : "Reset score"}
              </button>
            ) : null}
            <p className="ml-auto text-xs text-muted">
              {score.ended && !score.ended.counted
                ? "This game isn't counted in the score."
                : `${score.games.length} ${score.games.length === 1 ? "game" : "games"} finished`}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
