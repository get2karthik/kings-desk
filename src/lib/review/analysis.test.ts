import assert from "node:assert/strict";
import test from "node:test";
import { START_FEN } from "../classroom/desk.ts";
import {
  buildGame,
  fenAt,
  formatEval,
  judge,
  lineToSan,
  numberedLine,
  parseInfo,
  terminalEvaluation,
  winChance,
} from "./analysis.ts";

test("scores are read from White's side", () => {
  const line = "info depth 12 seldepth 16 multipv 1 score cp -8 nodes 47108 pv g8f6 d2d3";
  assert.deepEqual(parseInfo(line, "w"), { cp: -8, mate: null, depth: 12, pv: ["g8f6", "d2d3"] });
  assert.equal(parseInfo(line, "b")?.cp, 8);
  assert.equal(parseInfo("info depth 5 score mate 2 pv a1a8", "b")?.mate, -2);
});

test("bounds, side lines and score-less lines are ignored", () => {
  assert.equal(parseInfo("info depth 9 score cp 30 lowerbound pv e2e4", "w"), null);
  assert.equal(parseInfo("info depth 9 multipv 2 score cp 30 pv e2e4", "w"), null);
  assert.equal(parseInfo("info depth 9 currmove e2e4", "w"), null);
});

test("walking into mate is a blunder and giving it is best", () => {
  const game = buildGame(START_FEN, ["f3", "e5", "g4", "Qh4#"]);
  const mate = terminalEvaluation(fenAt(game, 4));
  assert.equal(mate?.winner, "b");
  const even = { cp: -80, mate: null, depth: 12, pv: ["d2d4"] };
  const lost = { cp: null, mate: -1, depth: 12, pv: ["d8h4"] };
  const g4 = judge(game.plies[2], even, lost, fenAt(game, 2));
  assert.equal(g4.verdict, "blunder");
  assert.equal(g4.bestSan, "d4");
  assert.equal(judge(game.plies[3], lost, mate!, fenAt(game, 3)).verdict, "best");
});

test("a Black move that helps White costs Black", () => {
  const game = buildGame(START_FEN, ["e4", "a6"]);
  const at = (cp: number) => ({ cp, mate: null, depth: 12, pv: ["e7e5"] });
  assert.equal(judge(game.plies[1], at(20), at(150), fenAt(game, 1)).verdict, "mistake");
  assert.equal(judge(game.plies[1], at(20), at(-60), fenAt(game, 1)).verdict, "good");
});

test("lines and labels", () => {
  const fen = "8/P6k/8/8/8/8/8/K7 w - - 0 41";
  assert.deepEqual(lineToSan(fen, ["a7a8q", "h7g7"]), ["a8=Q", "Kg7"]);
  assert.equal(numberedLine(fen, ["a8=Q", "Kg7", "Qe4"]), "41. a8=Q Kg7 42. Qe4");
  assert.equal(numberedLine(fen.replace(" w ", " b "), ["Kg7", "Kb2"]), "41… Kg7 42. Kb2");
  assert.equal(formatEval({ cp: -130, mate: null, depth: 1, pv: [] }), "−1.3");
  assert.equal(Math.round(winChance({ cp: 0, mate: null, depth: 1, pv: [] })), 50);
});
