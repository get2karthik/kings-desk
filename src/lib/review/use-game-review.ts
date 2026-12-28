import { useEffect, useMemo, useState } from "react";
import { fenAt, judge, terminalEvaluation, type Evaluation, type ReviewGame } from "./analysis";
import { ENGINES, Engine, LEVELS, type EngineId, type LevelId } from "./engine";

/** Run an engine over every position of a game, publishing results as they arrive. */
export function useGameReview(game: ReviewGame, engineId: EngineId, levelId: LevelId) {
  const [run, setRun] = useState<{ key: string; evals: (Evaluation | null)[] }>({
    key: "",
    evals: [],
  });
  const key = `${engineId}:${levelId}`;
  // Never show one engine's results under the other's name while it starts up.
  const evals = useMemo(() => (run.key === key ? run.evals : []), [run, key]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const total = game.plies.length + 1;

  useEffect(() => {
    let live = true;
    let engine: Engine | null = null;
    const results = Array<Evaluation | null>(total).fill(null);
    setRun({ key, evals: [...results] });
    setError(null);
    const level = LEVELS.find((item) => item.id === levelId) ?? LEVELS[0];
    const spec = ENGINES.find((item) => item.id === engineId) ?? ENGINES[0];
    const ucis = game.plies.map((ply) => ply.uci);

    async function work() {
      engine = new Engine(spec.url);
      await engine.start();
      for (let i = 0; i < total && live; i += 1) {
        const fen = fenAt(game, i);
        const turn = fen.split(" ")[1] === "b" ? "b" : "w";
        results[i] =
          terminalEvaluation(fen) ??
          (await engine.evaluate(game.rootFen, ucis.slice(0, i), turn, level));
        if (live) setRun({ key, evals: [...results] });
      }
    }
    work()
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : "The engine stopped.");
      })
      .finally(() => engine?.stop());
    return () => {
      live = false;
      engine?.stop();
    };
  }, [game, engineId, levelId, key, attempt, total]);

  const moves = useMemo(
    () =>
      game.plies.map((ply, i) => {
        const before = evals[i];
        const after = evals[i + 1];
        return before && after ? judge(ply, before, after, fenAt(game, i)) : null;
      }),
    [evals, game],
  );

  const done = evals.filter(Boolean).length;
  return {
    evals,
    moves,
    done,
    total,
    finished: done === total,
    error,
    retry: () => setAttempt((n) => n + 1),
  };
}
