import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Analysis from "./Analysis";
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
  it("steps through a past game and lets you try your own moves", async () => {
    fakeServer({
      "GET /games/4": {
        body: {
          id: 4, level: 3, color: "white", moves: ["f2f3", "e7e5", "g2g4", "d8h4"], status: "lost",
          reason: "checkmate", rating_change: -9, fen: "", rating: 1191, played_at: "2026-12-14T10:00:00Z",
        },
      },
    });
    render(<Analysis source={{ kind: "bot", id: 4 }} me={ME} />);
    expect(await screen.findByText("Checkmate: KhanalBot won")).toBeTruthy();
    expect(square("d8").getAttribute("aria-label")).toBe("d8, black queen");
    fireEvent.keyDown(document.body, { key: "End" });
    await waitFor(() => expect(square("h4").getAttribute("aria-label")).toBe("h4, black queen"));
    fireEvent.click(screen.getByRole("button", { name: "2. g4" }));
    expect(square("h4").getAttribute("aria-label")).toBe("h4");
    // Your own move instead of Qh4#.
    click("b8");
    click("c6");
    expect(screen.getByText(/Your own line from move 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to the game" }));
    expect(screen.queryByText(/Your own line/)).toBeNull();
    expect(screen.getByRole("button", { name: "2... Qh4#" })).toBeTruthy();
  });
});
