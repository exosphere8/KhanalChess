import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Analysis, { PLAY_MS } from "./Analysis";
import { callsTo, fakeServer } from "./fakeServer";
import Puzzles from "./Puzzles";
import Settings from "./Settings";

const square = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const click = (name: string) => fireEvent.click(square(name));
const ME = { id: 5, display_name: "Night Pool" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

// Black's king steps into the corner; the rook mates on the back rank.
const PUZZLE = {
  puzzle: { id: 5, fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8h8", "d1d8"], rating: 900, themes: ["Mate in 1"] },
  rating: 1200,
  solved: 3,
  streak: 2,
};

describe("Puzzles", () => {
  it("plays the mistake, then rates your solution", async () => {
    const fetchMock = fakeServer({
      "GET /puzzles/next": { body: PUZZLE },
      "POST /puzzles/5/result": { body: { rating: 1208, change: 8, rated: true } },
    });
    render(<Puzzles which="next" />);
    expect(await screen.findByText("White to play. Find the best move.", undefined, { timeout: 3000 })).toBeTruthy();
    expect(square("h8").getAttribute("aria-label")).toBe("h8, black king");
    click("d1");
    click("d8");
    expect(await screen.findByText("Solved!")).toBeTruthy();
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/puzzles/5/result")).toEqual([{ solved: true, hinted: false }]));
    expect(await screen.findByText("+8")).toBeTruthy();
    expect(screen.getByText(/Mate in 1/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next puzzle" })).toBeTruthy();
  });

  it("fails on a wrong move, and a hint makes it unrated", async () => {
    const fetchMock = fakeServer({
      "GET /puzzles/next": { body: PUZZLE },
      "POST /puzzles/5/result": { body: { rating: 1200, change: 0, rated: false } },
    });
    render(<Puzzles which="next" />);
    await screen.findByText("White to play. Find the best move.", undefined, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Hint" }));
    expect(square("d1").className).toContain("marked");
    expect(screen.getByText(/A hint makes this puzzle unrated/)).toBeTruthy();
    click("d1");
    click("d7");
    expect(await screen.findByText("Not the move. Try again, or see the solution.")).toBeTruthy();
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/puzzles/5/result")).toEqual([{ solved: false, hinted: true }]));
  });
});

describe("Settings", () => {
  it("deletes the account only after DELETE is typed", async () => {
    const fetchMock = fakeServer({ "DELETE /me": { status: 204 } });
    const onDeleted = vi.fn();
    render(<Settings me={ME} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete account?" });
    const confirm = within(dialog).getByRole("button", { name: "Delete" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(callsTo(fetchMock, "DELETE", "/me")).toEqual([{ confirm: "DELETE" }]);
  });

  it("switches settings on and off", () => {
    fakeServer({});
    render(<Settings me={ME} onDeleted={() => {}} />);
    const coords = screen.getByRole("switch", { name: /Board coordinates/ }) as HTMLInputElement;
    expect(coords.checked).toBe(true);
    fireEvent.click(coords);
    expect(coords.checked).toBe(false);
    expect(JSON.parse(localStorage.getItem("kc-settings")!).coordinates).toBe(false);
    fireEvent.click(coords);
  });
});

describe("Review", () => {
  const GAME = {
    id: 4, level: 3, color: "white", moves: ["f2f3", "e7e5", "g2g4", "d8h4"], status: "lost",
    reason: "checkmate", rating_change: -9, fen: "", rating: 1191, played_at: "2026-12-14T10:00:00Z",
  };

  it("steps through a past game with the pieces fixed where they were played", async () => {
    fakeServer({ "GET /games/4": { body: GAME } });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText("Checkmate: KhanalBot won")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Game review" })).toBeTruthy();
    expect(square("d8").getAttribute("aria-label")).toBe("d8, black queen");
    fireEvent.keyDown(document.body, { key: "End" });
    await waitFor(() => expect(square("h4").getAttribute("aria-label")).toBe("h4, black queen"));
    fireEvent.click(screen.getByRole("button", { name: "2. g4" }));
    expect(square("h4").getAttribute("aria-label")).toBe("h4");
    // The pieces cannot be moved: a review shows the game as it was played.
    click("b8");
    click("c6");
    expect(square("b8").getAttribute("aria-label")).toBe("b8, black knight");
    expect(square("c6").getAttribute("aria-label")).toBe("c6");
    expect(screen.queryByRole("button", { name: "Suggest a move" })).toBeNull();
    // Your own moves go on the analysis board, from the position shown.
    const tryLink = screen.getByRole("link", { name: "Try your own moves from here" });
    expect(tryLink.getAttribute("href")).toBe("#analysis/f2f3.e7e5.g2g4");
  });

  it("plays the moves one by one, and pauses", async () => {
    fakeServer({ "GET /games/4": { body: GAME } });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText("Checkmate: KhanalBot won")).toBeTruthy();
    vi.useFakeTimers();
    // One move at a time, letting the screen catch up after each.
    const wait = (moves: number) => {
      for (let i = 0; i < moves; i++) act(() => vi.advanceTimersByTime(PLAY_MS));
    };
    try {
      fireEvent.click(screen.getByRole("button", { name: "Play the moves" }));
      expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
      wait(1);
      expect(square("f3").getAttribute("aria-label")).toBe("f3, white pawn");
      // The space bar pauses; the board stays where it is.
      fireEvent.keyDown(document.body, { key: " " });
      wait(3);
      expect(square("e5").getAttribute("aria-label")).toBe("e5");
      // Play again runs to the end and stops there.
      fireEvent.click(screen.getByRole("button", { name: "Play the moves" }));
      wait(3);
      expect(square("h4").getAttribute("aria-label")).toBe("h4, black queen");
      expect(screen.getByRole("button", { name: "Play from the start" })).toBeTruthy();
      // Picking a move by hand stops the playback.
      fireEvent.click(screen.getByRole("button", { name: "Play from the start" }));
      expect(square("f3").getAttribute("aria-label")).toBe("f3");
      fireEvent.click(screen.getByRole("button", { name: "2. g4" }));
      expect(screen.getByRole("button", { name: "Play the moves" })).toBeTruthy();
      wait(3);
      expect(square("h4").getAttribute("aria-label")).toBe("h4");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the free analysis board movable", () => {
    render(<Analysis source={{ kind: "free", moves: [] }} me={ME} />);
    expect(screen.getByRole("heading", { name: "Analysis" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Play the moves" })).toBeNull();
    click("e2");
    click("e4");
    expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn");
    expect(screen.getByRole("button", { name: "Suggest a move" })).toBeTruthy();
  });
});
