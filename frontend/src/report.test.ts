import { describe, expect, it } from "vitest";
import { parseInfo } from "./engine";
import { replay } from "./positions";
import {
  chanceOf,
  EMPTY_VIEW,
  gameAccuracy,
  gradeMoves,
  isSacrifice,
  moveAccuracy,
  scoreText,
  toView,
  type View,
} from "./report";

const view = (over: Partial<View>): View => ({ ...EMPTY_VIEW, ...over });
const fensOf = (moves: string[]) => replay(moves).map((p) => p.fen);
const noBook = () => false;

describe("winning chances", () => {
  it("are even at 0, and rise with the score", () => {
    expect(chanceOf(0, null)).toBe(50);
    expect(chanceOf(100, null)).toBeCloseTo(59.1, 1);
    expect(chanceOf(-300, null)).toBeCloseTo(25, 0);
    expect(chanceOf(5000, null)).toBe(chanceOf(1000, null));
  });

  it("are certain with a mate on the board", () => {
    expect(chanceOf(null, 3)).toBe(100);
    expect(chanceOf(null, -1)).toBe(0);
  });
});

describe("move accuracy", () => {
  it("is 100 for a move that keeps the chances, and falls as they drop", () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(60, 65)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.6, 1);
    expect(moveAccuracy(90, 10)).toBeCloseTo(1, 0);
  });
});

describe("sacrifices", () => {
  it("are a piece left where it can be taken for less", () => {
    // The queen steps where a pawn takes it.
    expect(isSacrifice("4k3/8/8/7p/8/8/8/3QK3 w - - 0 1", "d1g4")).toBe(true);
    // Bishop takes on h7 with check, and the king takes it back.
    expect(isSacrifice("r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8", "d3h7")).toBe(true);
  });

  it("are not a safe move, a pawn, or a fair trade", () => {
    expect(isSacrifice("4k3/8/3p4/8/8/8/8/3QK3 w - - 0 1", "d1d4")).toBe(false);
    expect(isSacrifice("4k3/8/3p4/8/8/8/4P3/4K3 w - - 0 1", "e2e4")).toBe(false);
    // Knight takes a knight; a pawn takes back: even.
    expect(isSacrifice("4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1", "f3e5")).toBe(false);
  });
});

describe("grading a game", () => {
  // Fool's mate: 1. f3 e5 2. g4?? Qh4#
  const moves = ["f2f3", "e7e5", "g2g4", "d8h4"];
  const fens = fensOf(moves);
  const views = [
    view({ cp: 20, best: "e2e4", cp2: 15 }),
    view({ cp: -60, best: "e7e5", cp2: -55 }),
    view({ cp: -40, best: "e2e4", cp2: -45 }),
    view({ mate: -1, best: "d8h4", cp2: -200 }),
    EMPTY_VIEW,
  ];

  it("calls the only good move at a moment that mattered great", () => {
    // After 1. f3 e5, 2. e4 is best and the second best is far worse.
    const sharp = [...views.slice(0, 2), view({ cp: 0, best: "e2e4", cp2: -300 }), ...views.slice(3)];
    const graded = gradeMoves(fensOf(["f2f3", "e7e5", "e2e4"]), ["f2f3", "e7e5", "e2e4"], sharp.slice(0, 3).concat(view({ cp: 0 })), noBook);
    expect(graded[2].grade).toBe("great");
  });

  it("calls a queen sacrifice that forces mate brilliant", () => {
    // Morphy's Opera Game, 1858: 16. Qb8+!! Nxb8 17. Rd8#
    const opera = "e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7".split(" ");
    const before = fensOf(opera).at(-1)!;
    const fens = [before, fensOf([...opera, "b3b8"]).at(-1)!];
    const graded = gradeMoves(fens, ["b3b8"], [view({ mate: 2, best: "b3b8", cp2: 400 }), view({ mate: 1, best: "d7b8" })], noBook);
    expect(graded[0].grade).toBe("brilliant");
  });

  it("grades each move from the chances before and after it", () => {
    const graded = gradeMoves(fens, moves, views, noBook);
    // Mate in one is Best, not Great: Black was winning already.
    expect(graded.map((g) => g.grade)).toEqual(["inaccuracy", "best", "blunder", "best"]);
    expect(graded[2].best).toBe("e2e4");
    expect(graded[1].best).toBeNull();
    // Mate: Black's chance ends at 100.
    expect(graded[3].after).toBe(100);
  });

  it("calls the opening moves book while they follow a known opening", () => {
    const book = (fen: string) => fen === fens[1] || fen === fens[2];
    expect(gradeMoves(fens, moves, views, book).map((g) => g.grade).slice(0, 3)).toEqual(["book", "book", "blunder"]);
  });

  it("gives the player who blundered the lower accuracy", () => {
    const graded = gradeMoves(fens, moves, views, noBook);
    const white = [views[0], views[1], views[2], views[3]].map((v) => chanceOf(v.cp, v.mate)).concat(0);
    const whiteAccuracy = gameAccuracy(white, graded, "w")!;
    const blackAccuracy = gameAccuracy(white, graded, "b")!;
    expect(blackAccuracy).toBeGreaterThan(90);
    expect(whiteAccuracy).toBeLessThan(40);
  });

  it("marks a missed chance after the other side went wrong", () => {
    // 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6?? 4. a3 (Qxf7# was mate)
    const line = ["e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "a2a3"];
    const lineViews = [
      view({ cp: 30, best: "e2e4" }),
      view({ cp: 30, best: "e7e5" }),
      view({ cp: 30, best: "g1f3" }),
      view({ cp: 0, best: "b8c6" }),
      view({ cp: 10, best: "f1c4" }),
      view({ cp: 10, best: "g7g6" }),
      view({ mate: 1, best: "h5f7" }),
      view({ cp: -60, best: "f6h5" }),
    ];
    const graded = gradeMoves(fensOf(line), line, lineViews, noBook);
    expect(graded[5].grade).toBe("blunder");
    expect(graded[6].grade).toBe("miss");
    expect(graded[6].best).toBe("h5f7");
  });
});

describe("the engine's words", () => {
  it("reads the score and best move of each candidate", () => {
    expect(parseInfo("info depth 14 seldepth 20 multipv 2 score cp -71 nodes 10 pv c3d4 d5b4")).toEqual({
      rank: 2,
      depth: 14,
      candidate: { move: "c3d4", cp: -71, mate: null },
    });
    expect(parseInfo("info depth 9 multipv 1 score mate 3 upperbound pv h5f7")?.candidate).toEqual({ move: "h5f7", cp: null, mate: 3 });
    expect(parseInfo("info string NNUE evaluation using nn.bin")).toBeNull();
    expect(parseInfo("bestmove e2e4 ponder e7e5")).toBeNull();
  });

  it("turns scores to White's side", () => {
    const black = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    expect(toView(black, { move: "e7e5", cp: 25, mate: null }, { cp: -10, mate: null })).toEqual({
      cp: -25, mate: null, best: "e7e5", cp2: 10, mate2: null,
    });
  });

  it("writes scores as players read them", () => {
    expect(scoreText(83, null)).toBe("+0.8");
    expect(scoreText(-120, null)).toBe("-1.2");
    expect(scoreText(null, 3)).toBe("#3");
    expect(scoreText(null, -2)).toBe("-#2");
  });
});
