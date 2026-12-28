import { previewApi } from "@/lib/preview-api";
import { parseInfo, type Evaluation } from "./analysis.ts";

export type EngineId = "stockfish" | "lozza";

export const ENGINES: { id: EngineId; name: string; blurb: string; url: string }[] = [
  {
    id: "stockfish",
    name: "Stockfish 19",
    blurb: "The stronger of the two. Start here.",
    url: "/engines/stockfish-loader.js#stockfish-19-lite-single.wasm",
  },
  {
    id: "lozza",
    name: "Lozza 12",
    blurb: "A separate engine, good for a second opinion.",
    url: "/engines/lozza-12.js",
  },
];

export const LEVELS = [
  { id: "quick", name: "Quick", depth: 16, movetime: 2000 },
  { id: "deep", name: "Deep", depth: 20, movetime: 6000 },
] as const;
export type LevelId = (typeof LEVELS)[number]["id"];

const START_TIMEOUT = 30_000;

/** One chess engine in a Web Worker, spoken to over UCI, one search at a time. */
export class Engine {
  private worker: Worker;
  private onLine: (line: string) => void = () => {};
  private onFail: (error: Error) => void = () => {};
  private failure: Error | null = null;

  constructor(url: string) {
    this.worker = new Worker(previewApi(url));
    this.worker.onmessage = (event: MessageEvent) => {
      for (const line of String(event.data).split("\n")) this.onLine(line.trim());
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.fail(new Error("The engine could not start in this browser."));
    };
  }

  private fail(error: Error) {
    this.failure = error;
    this.onFail(error);
  }

  private run<T>(
    commands: string[],
    timeout: number,
    read: (line: string) => T | undefined,
  ): Promise<T> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => this.fail(new Error("The engine stopped answering.")),
        timeout,
      );
      const settle = () => {
        clearTimeout(timer);
        this.onLine = () => {};
        this.onFail = () => {};
      };
      this.onFail = (error) => {
        settle();
        reject(error);
      };
      this.onLine = (line) => {
        const value = read(line);
        if (value === undefined) return;
        settle();
        resolve(value);
      };
      for (const command of commands) this.worker.postMessage(command);
    });
  }

  async start(): Promise<void> {
    await this.run(["uci"], START_TIMEOUT, (line) => (line === "uciok" ? true : undefined));
    await this.run(
      ["setoption name Hash value 32", "ucinewgame", "isready"],
      START_TIMEOUT,
      (line) => (line === "readyok" ? true : undefined),
    );
  }

  /** `moves` are sent too, so the engine knows about repetitions. */
  evaluate(
    rootFen: string,
    moves: string[],
    turn: "w" | "b",
    limit: { depth: number; movetime: number },
  ): Promise<Evaluation> {
    let latest: Evaluation | null = null;
    const position = `position fen ${rootFen}${moves.length ? ` moves ${moves.join(" ")}` : ""}`;
    const go = `go depth ${limit.depth} movetime ${limit.movetime}`;
    return this.run([position, go], limit.movetime + 15_000, (line) => {
      latest = parseInfo(line, turn) ?? latest;
      if (!line.startsWith("bestmove")) return undefined;
      const best = line.split(/\s+/)[1];
      const found = latest ?? { cp: 0, mate: null, depth: 0, pv: [] };
      return best && found.pv[0] !== best ? { ...found, pv: [best] } : found;
    });
  }

  stop() {
    this.failure ??= new Error("stopped");
    this.onFail(this.failure);
    this.worker.terminate();
  }
}
