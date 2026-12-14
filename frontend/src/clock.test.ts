import { describe, expect, it } from "vitest";
import type { GameClock } from "./api";
import { formatClock, timeLeft } from "./clock";

describe("formatClock", () => {
  it("shows minutes and seconds, rounded up", () => {
    expect(formatClock(300_000)).toBe("5:00");
    expect(formatClock(299_001)).toBe("5:00");
    expect(formatClock(299_000)).toBe("4:59");
    expect(formatClock(61_000)).toBe("1:01");
    expect(formatClock(10_000)).toBe("0:10");
  });

  it("shows tenths in the last ten seconds and never goes below zero", () => {
    expect(formatClock(9_999)).toBe("0:10");
    expect(formatClock(9_900)).toBe("0:09.9");
    expect(formatClock(9_401)).toBe("0:09.5");
    expect(formatClock(50)).toBe("0:00.1");
    expect(formatClock(0)).toBe("0:00.0");
    expect(formatClock(-300)).toBe("0:00.0");
  });
});

describe("timeLeft", () => {
  const clock: GameClock = { control: "5+3", initial: 300_000, increment: 3_000, white: 120_000, black: 90_000, running: "white" };

  it("counts down only the running side", () => {
    expect(timeLeft(clock, "white", 20_000)).toBe(100_000);
    expect(timeLeft(clock, "black", 20_000)).toBe(90_000);
    expect(timeLeft(clock, "white", 500_000)).toBe(0);
  });
});
