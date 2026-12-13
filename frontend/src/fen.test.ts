import { describe, expect, it } from "vitest";
import { parseFen, START_FEN, toUci } from "./fen";

describe("fen", () => {
  it("reads the start position", () => {
    const { squares, turn } = parseFen(START_FEN);
    expect(squares).toHaveLength(64);
    expect(squares.slice(0, 8).join("")).toBe("rnbqkbnr");
    expect(squares[60]).toBe("K");
    expect(squares[36]).toBe("");
    expect(turn).toBe("w");
  });

  it("writes moves in UCI and promotes pawns to a queen", () => {
    const { squares } = parseFen(START_FEN);
    expect(toUci(squares, 52, 36)).toBe("e2e4");
    const promo = parseFen("8/4P3/8/8/8/8/8/k6K w - - 0 1").squares;
    expect(toUci(promo, 12, 4)).toBe("e7e8q");
  });
});
