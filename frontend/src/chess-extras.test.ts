import { describe, expect, it } from "vitest";
import { evalText } from "./Analysis";
import names from "./openings.json";
import { openingOf } from "./opening";
import { material, replay, toPgn } from "./positions";
import { soundFor } from "./sound";
import { DEFAULTS, getSettings, resetSettings, setSetting } from "./settings";

describe("material", () => {
  it("is even at the start", () => {
    expect(material("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")).toEqual({ w: [], b: [], diff: 0 });
  });

  it("lists what each side took, best first, and who is ahead", () => {
    // White has taken a knight and a pawn; Black has taken a pawn.
    const result = material("r1bqkbnr/ppp2ppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1");
    expect(result.w).toEqual(["n", "p", "p"]);
    expect(result.b).toEqual(["p"]);
    expect(result.diff).toBe(4);
  });
});

describe("toPgn", () => {
  it("writes the tags, the moves and the result", () => {
    const pgn = toPgn(["f2f3", "e7e5", "g2g4", "d8h4"], {
      white: "Night Pool",
      black: "KhanalBot · Hard",
      result: "0-1",
      date: new Date(2026, 11, 14),
      termination: "Checkmate",
    });
    expect(pgn).toContain('[White "Night Pool"]');
    expect(pgn).toContain('[Date "2026.12.14"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain("1. f3 e5 2. g4 Qh4#");
    expect(pgn.trim().endsWith("0-1")).toBe(true);
  });
});

describe("openings", () => {
  it("names the deepest known position", () => {
    const fens = replay(["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4", "g8f6", "b1c3", "a7a6"]).map((p) => p.fen);
    expect(openingOf(names, fens)).toEqual({ eco: "B90", name: "Sicilian Defense: Najdorf Variation" });
  });

  it("knows a move order that reaches the same position", () => {
    const fens = replay(["g1f3", "d7d5", "d2d4"]).map((p) => p.fen);
    expect(openingOf(names, fens)?.name).toMatch(/Queen's Pawn Game/);
  });

  it("has no name for the start", () => {
    expect(openingOf(names, replay([]).map((p) => p.fen))).toBeNull();
  });
});

describe("sounds", () => {
  it.each([
    ["e4", "move"],
    ["Nxe5", "capture"],
    ["O-O-O", "castle"],
    ["Qh4#", "check"],
    ["Bb5+", "check"],
    ["e8=Q", "promote"],
  ])("%s sounds like a %s", (san, sound) => {
    expect(soundFor(san)).toBe(sound);
  });
});

describe("settings", () => {
  it("are kept in this browser and start from the defaults", () => {
    resetSettings();
    expect(getSettings()).toEqual(DEFAULTS);
    setSetting("sound", false);
    expect(getSettings().sound).toBe(false);
    expect(JSON.parse(localStorage.getItem("kc-settings")!).sound).toBe(false);
    resetSettings();
  });
});

describe("evalText", () => {
  it("reads like a chess engine", () => {
    expect(evalText({ move: "e2e4", san: "e4", score: 40, mate: null, depth: 4 })).toBe("+0.4");
    expect(evalText({ move: "e2e4", san: "e4", score: -125, mate: null, depth: 4 })).toBe("-1.3");
    expect(evalText({ move: "h5f7", san: "Qxf7#", score: null, mate: 1, depth: 1 })).toBe("#1");
    expect(evalText({ move: "a1a2", san: "Ra2", score: null, mate: -2, depth: 3 })).toBe("-#2");
  });
});
