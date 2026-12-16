import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Analysis from "./Analysis";
import { analyseGame } from "./engine";
import { callsTo, fakeServer } from "./fakeServer";
import type { ReportData } from "./report";

// The test browser has no Web Workers, so a stand-in engine answers at
// once with what Stockfish says about Fool's mate.
const FOOLS_MATE: ReportData = {
  engine: "Stockfish 19 lite",
  depth: 14,
  positions: [
    { cp: 20, mate: null, best: "e2e4", cp2: 15, mate2: null },
    { cp: -60, mate: null, best: "e7e5", cp2: -55, mate2: null },
    { cp: -40, mate: null, best: "e2e4", cp2: -45, mate2: null },
    { cp: null, mate: -1, best: "d8h4", cp2: -200, mate2: null },
    { cp: null, mate: null, best: null, cp2: null, mate2: null },
  ],
};
vi.mock("./engine", async (original) => ({
  ...(await original<typeof import("./engine")>()),
  analyseGame: vi.fn((fens: string[], onProgress: (done: number, total: number) => void) => {
    onProgress(fens.length, fens.length);
    return { result: Promise.resolve(FOOLS_MATE), stop: () => {} };
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(analyseGame).mockClear();
});

const ME = { id: 5, display_name: "Night Pool" };
const GAME = {
  id: 4, level: 3, color: "white", moves: ["f2f3", "e7e5", "g2g4", "d8h4"], status: "lost",
  reason: "checkmate", rating_change: -9, fen: "", rating: 1191, played_at: "2026-12-14T10:00:00Z",
};
const LIMITS = { plan: "free", left_today: null, per_day: 3, free_per_day: 3, pro_per_day: 10, limits_from: "2027-01-01" };

describe("Game report", () => {
  it("runs the engine on request, shows accuracy and grades, and saves the report", async () => {
    const server = fakeServer({
      "GET /games/4": { body: GAME },
      "GET /analyses/bot/4": { body: { ...LIMITS, started: false, report: null } },
      "POST /analyses/bot/4": { body: { ...LIMITS, started: true } },
      "PUT /analyses/bot/4": { body: { saved: true } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText(/Free for everyone until 1 January/)).toBeTruthy();
    expect(screen.getByText(/Then Free has 3 reports a day and Pro 10/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Analyse this game" }));
    expect(await screen.findAllByText("Accuracy", { selector: ".accuracy-label" })).toHaveLength(2);
    expect(callsTo(server, "POST", "/analyses/bot/4")).toHaveLength(1);
    await waitFor(() => expect(callsTo(server, "PUT", "/analyses/bot/4")).toEqual([FOOLS_MATE]));
    expect(vi.mocked(analyseGame).mock.calls[0][0]).toHaveLength(5);

    // Every move carries its grade, in the list and in its label.
    const moves = screen.getByRole("region", { name: "Moves" });
    expect(within(moves).getByRole("button", { name: "2. g4, Blunder" })).toBeTruthy();
    // 1. f3 is a named opening (the Barnes Opening): a book move.
    await waitFor(() => expect(within(moves).getByRole("button", { name: "1. f3, Book" })).toBeTruthy());

    // The blunder is a key moment, one press away.
    const moments = screen.getByRole("region", { name: "Key moments" });
    expect(within(moments).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["2. g4, Blunder"]);
    fireEvent.click(within(moments).getByRole("button", { name: "2. g4, Blunder" }));
    expect(screen.getByText("g4 is a blunder. Best was e4.")).toBeTruthy();
    expect(screen.getByText("Qh4#", { selector: "strong" })).toBeTruthy();
    expect(within(moments).getByRole("button", { name: "2. g4, Blunder" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens a saved report at once, without the engine", async () => {
    fakeServer({
      "GET /games/4": { body: GAME },
      "GET /analyses/bot/4": { body: { ...LIMITS, started: true, report: FOOLS_MATE } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findAllByRole("button", { name: "2. g4, Blunder" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Analyse this game" })).toBeNull();
    expect(analyseGame).not.toHaveBeenCalled();
  });

  it("starts by itself when opened from the end of a game", async () => {
    const server = fakeServer({
      "GET /games/4": { body: GAME },
      "GET /analyses/bot/4": { body: { ...LIMITS, started: false, report: null } },
      "POST /analyses/bot/4": { body: { ...LIMITS, started: true } },
      "PUT /analyses/bot/4": { body: { saved: true } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} autoStart />);
    expect(await screen.findAllByText("Accuracy", { selector: ".accuracy-label" })).toHaveLength(2);
    expect(callsTo(server, "POST", "/analyses/bot/4")).toHaveLength(1);
    expect(analyseGame).toHaveBeenCalledTimes(1);
  });

  it("does not start by itself when the report is already saved", async () => {
    const server = fakeServer({
      "GET /games/4": { body: GAME },
      "GET /analyses/bot/4": { body: { ...LIMITS, started: true, report: FOOLS_MATE } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} autoStart />);
    expect(await screen.findAllByRole("button", { name: "2. g4, Blunder" })).toHaveLength(2);
    expect(callsTo(server, "POST", "/analyses/bot/4")).toHaveLength(0);
    expect(analyseGame).not.toHaveBeenCalled();
  });

  it("says when today's reports are used up", async () => {
    fakeServer({
      "GET /games/4": { body: GAME },
      "GET /analyses/bot/4": { body: { ...LIMITS, left_today: 0, started: false, report: null } },
      "POST /analyses/bot/4": { status: 402, body: { detail: "free_limit" } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText("0 of 3 reports left today on Free.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Analyse this game" }));
    expect(await screen.findByText(/You have used today's 3 reports. More tomorrow, or 10 a day on Pro./)).toBeTruthy();
    expect(analyseGame).not.toHaveBeenCalled();
  });

  it("is not offered while the game is still being played", async () => {
    fakeServer({
      "GET /games/4": { body: { ...GAME, status: "playing", moves: ["e2e4"], reason: null } },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText("Still being played")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Game report" })).toBeNull();
  });
});
