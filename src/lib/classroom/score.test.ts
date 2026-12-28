import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_DESK, playMove, type DeskState } from "./desk.ts";
import {
  MAX_GAMES,
  REVIEWABLE_GAMES,
  endGame,
  formatPoints,
  material,
  naturalResult,
  tally,
  undoStep,
} from "./score.ts";

function play(desk: DeskState, moves: string): DeskState {
  for (const uci of moves.split(" ")) {
    const played = playMove(desk.fen, uci.slice(0, 2), uci.slice(2, 4));
    assert.ok(played, uci);
    desk = {
      ...desk,
      fen: played.fen,
      history: [...desk.history, { san: played.san, from: played.from, to: played.to }],
    };
    const result = naturalResult(desk.rootFen, desk.history);
    if (result) desk = endGame(desk, result.result, result.reason);
  }
  return desk;
}
const FOOLS_MATE = "f2f3 e7e5 g2g4 d8h4";

test("checkmate scores for the player on the winning colour", () => {
  const desk = play(EMPTY_DESK, FOOLS_MATE);
  assert.deepEqual(tally(desk.score), [0, 1]);
  assert.equal(desk.score.games[0].moves, "f3 e5 g4 Qh4#");
  const swapped = play({ ...EMPTY_DESK, score: { ...EMPTY_DESK.score, whiteSeat: 1 } }, FOOLS_MATE);
  assert.deepEqual(tally(swapped.score), [1, 0]);
});

test("a finished game is only counted once", () => {
  const desk = play(EMPTY_DESK, FOOLS_MATE);
  assert.equal(endGame(desk, "1-0", "Resignation"), desk);
});

test("undo takes a mating move and its point back", () => {
  const desk = undoStep(play(EMPTY_DESK, FOOLS_MATE));
  assert.deepEqual(tally(desk.score), [0, 0]);
  assert.equal(desk.history.length, 3);
  assert.equal(desk.score.ended, null);
});

test("undo after a resignation reopens the game without losing a move", () => {
  const desk = undoStep(endGame(play(EMPTY_DESK, "e2e4 e7e5"), "1-0", "Resignation"));
  assert.equal(desk.history.length, 2);
  assert.equal(desk.score.games.length, 0);
});

test("repetition is seen through the move list", () => {
  const desk = play(EMPTY_DESK, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8");
  assert.equal(desk.score.ended?.reason, "Threefold repetition");
  assert.deepEqual(tally(desk.score), [0.5, 0.5]);
});

test("practice positions do not score", () => {
  const fen = "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1";
  const desk = play({ ...EMPTY_DESK, fen, rootFen: fen }, "a1a8");
  assert.equal(desk.score.ended?.counted, false);
  assert.deepEqual(tally(desk.score), [0, 0]);
});

test("trimming old games keeps the points and stays small", () => {
  let desk = EMPTY_DESK;
  for (let i = 0; i < MAX_GAMES + 5; i += 1) {
    desk = play({ ...EMPTY_DESK, score: { ...desk.score, ended: null } }, FOOLS_MATE);
  }
  assert.equal(desk.score.games.length, MAX_GAMES);
  assert.deepEqual(tally(desk.score), [0, MAX_GAMES + 5]);
  assert.equal(desk.score.games.filter((game) => game.moves).length, REVIEWABLE_GAMES);
});

test("captures and material lead", () => {
  const desk = play(EMPTY_DESK, "e2e4 d7d5 e4d5 d8d5 b1c3 d5e5 f1e2");
  assert.deepEqual(material(desk.rootFen, desk.history), {
    captured: { w: ["p"], b: ["p"] },
    lead: 0,
  });
});

test("half points", () => {
  assert.deepEqual([0, 0.5, 1, 2.5].map(formatPoints), ["0", "½", "1", "2½"]);
});
