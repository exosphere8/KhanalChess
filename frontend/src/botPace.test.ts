import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_THINK, MIN_THINK, thinkingTime, waitForBot } from "./botPace";

afterEach(() => {
  vi.useRealTimers();
});

describe("KhanalBot's thinking time", () => {
  it("is between 1.3 and 2 seconds", () => {
    expect(thinkingTime(() => 0)).toBe(1300);
    expect(thinkingTime(() => 0.5)).toBe(1650);
    expect(thinkingTime(() => 0.999)).toBeLessThan(2000);
    for (let i = 0; i < 200; i++) {
      const think = thinkingTime();
      expect(think).toBeGreaterThanOrEqual(MIN_THINK);
      expect(think).toBeLessThanOrEqual(MAX_THINK);
    }
  });

  it("waits out the rest of the time after a quick server answer", async () => {
    vi.useFakeTimers();
    const since = Date.now();
    vi.advanceTimersByTime(200); // the server took 0.2 seconds
    let moved = false;
    const waiting = waitForBot(since, 1500).then(() => (moved = true));
    await vi.advanceTimersByTimeAsync(1299);
    expect(moved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(moved).toBe(true);
  });

  it("does not wait more after a slow server answer", async () => {
    vi.useFakeTimers();
    const since = Date.now();
    vi.advanceTimersByTime(2500);
    let moved = false;
    void waitForBot(since, 1500).then(() => (moved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(moved).toBe(true);
  });
});
