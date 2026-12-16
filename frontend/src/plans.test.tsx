import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeServer } from "./fakeServer";
import { PlansNotice } from "./plans";
import Puzzles from "./Puzzles";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const PUZZLE = {
  puzzle: { id: 5, fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8h8", "d1d8"], rating: 900, themes: ["Mate in 1"] },
  rating: 1200,
  solved: 3,
  streak: 2,
  plan: "free",
  free_per_day: 5,
  limits_from: "2027-01-01",
};

describe("The plans notice", () => {
  it("tells everyone about Free and Pro, and closes for good", () => {
    render(<PlansNotice now={Date.UTC(2026, 11, 15)} />);
    const notice = screen.getByRole("region", { name: "Free and Pro, from 1 January 2027" });
    expect(notice.textContent).toContain("5 puzzles a day, plus the daily puzzle");
    expect(notice.textContent).toContain("3 game reports a day");
    expect(notice.textContent).toContain("Unlimited puzzles, and 10 game reports a day");
    expect(notice.textContent).toContain("Unlimited puzzles");
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("region")).toBeNull();
    cleanup();
    render(<PlansNotice now={Date.UTC(2026, 11, 16)} />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("is gone after January", () => {
    render(<PlansNotice now={Date.UTC(2027, 1, 1)} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("Puzzles on the free plan", () => {
  it("says what changes on 1 January", async () => {
    fakeServer({ "GET /puzzles/next": { body: { ...PUZZLE, left_today: null } } });
    render(<Puzzles which="next" />);
    expect(await screen.findByText(/From 1 January 2027: Free has 5 puzzles a day/)).toBeTruthy();
  });

  it("counts the free puzzles left once the limit is on", async () => {
    fakeServer({ "GET /puzzles/next": { body: { ...PUZZLE, left_today: 3 } } });
    render(<Puzzles which="next" />);
    expect(await screen.findByText(/Free plan: 3 of 5 new puzzles left today/)).toBeTruthy();
  });

  it("stops at the daily limit and points to today's puzzle", async () => {
    fakeServer({ "GET /puzzles/next": { status: 402, body: { detail: "free_limit" } } });
    render(<Puzzles which="next" />);
    expect(await screen.findByRole("heading", { name: "That's your 5 free puzzles for today" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Today's puzzle" }).getAttribute("href")).toBe("#puzzles/daily");
  });

  it("shows no limit on Pro", async () => {
    fakeServer({ "GET /puzzles/next": { body: { ...PUZZLE, plan: "pro", left_today: null } } });
    render(<Puzzles which="next" />);
    expect(await screen.findByText("Pro: unlimited puzzles.")).toBeTruthy();
  });
});
