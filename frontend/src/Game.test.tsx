import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerGame } from "./api";
import { callsTo, fakeServer } from "./fakeServer";
import { START_FEN } from "./fen";
import Game from "./Game";
import { waitForBot } from "./botPace";

// KhanalBot's thinking time (1.3 to 2 seconds) is tested in botPace.test.ts;
// here it answers at once, and the tests check that it was asked to wait.
vi.mock("./botPace", async (original) => ({
  ...(await original<typeof import("./botPace")>()),
  waitForBot: vi.fn(() => Promise.resolve()),
}));

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const AFTER_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
const reply = (body: object) => ({ ok: true, status: 200, json: async () => body });

function answer(body: object) {
  const fetchMock = vi.fn().mockResolvedValue(reply(body));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const square = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const click = (name: string) => fireEvent.click(square(name));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Game between two people", () => {
  const friendGame = () => render(<Game mode="friend" playerName="Night Pool" />);

  it("starts with White to move and the pieces in place", () => {
    friendGame();
    expect(screen.getByRole("status").textContent).toBe("White to move");
    expect(square("e1").getAttribute("aria-label")).toBe("e1, white king");
    expect(square("d8").getAttribute("aria-label")).toBe("d8, black queen");
  });

  it("shows where the selected piece can go", () => {
    friendGame();
    click("g1");
    const hints = [...document.querySelectorAll(".square")].filter((s) => s.querySelector(".hint"));
    expect(hints.map((s) => s.getAttribute("data-index")).sort()).toEqual(["45", "47"]); // f3, h3
  });

  it("moves at once and lets the server check the move", async () => {
    const fetchMock = answer({ valid: true, san: "e4", fen: AFTER_E4, game_over: false, result: null });
    friendGame();
    click("e2");
    click("e4");
    expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn");
    expect(screen.getByRole("status").textContent).toBe("Black to move");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/move");
    expect(JSON.parse(init.body)).toEqual({ fen: START_FEN, move: "e2e4" });
  });

  it("does not ask the server about a move that is not legal", () => {
    const fetchMock = answer({});
    friendGame();
    click("e2");
    click("e5");
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("takes the move back when the server refuses it", async () => {
    answer({ valid: false, error: "illegal move" });
    friendGame();
    click("e2");
    click("e4");
    await screen.findByText("The server did not accept that move.");
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });

  it("takes the move back when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    friendGame();
    click("e2");
    click("e4");
    await screen.findByText(/Could not reach the server/);
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });

  it("flips the board so Black is at the bottom", () => {
    friendGame();
    const first = () => document.querySelector(".square")?.getAttribute("aria-label");
    expect(first()).toBe("a8, black rook");
    fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    expect(first()).toBe("h1, white rook");
  });

  it("undoes the last move", async () => {
    answer({ valid: true, san: "e4", fen: AFTER_E4, game_over: false, result: null });
    friendGame();
    const undo = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    click("e2");
    click("e4");
    await waitFor(() => expect(undo.disabled).toBe(false));
    fireEvent.click(undo);
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });

  it("asks before starting again, and has no chat", async () => {
    answer({ valid: true, san: "e4", fen: AFTER_E4, game_over: false, result: null });
    friendGame();
    expect(screen.queryByRole("region", { name: "Chat" })).toBeNull();
    click("e2");
    click("e4");
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(screen.getByText("This ends the game you are playing.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn");
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });

  it("shows how the game ended", async () => {
    answer({ valid: true });
    friendGame();
    // Fool's mate: 1. f3 e5 2. g4 Qh4#
    for (const [a, b] of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]]) {
      click(a);
      click(b);
      await act(async () => {});
    }
    expect(screen.getByRole("status").textContent).toBe("Checkmate: Black wins");
    expect(document.querySelector(".square.check")?.getAttribute("aria-label")).toBe("e1, white king");
  });
});

describe("Game against the bot", () => {
  const game = (over: Partial<ServerGame> = {}): ServerGame => ({
    id: 1,
    level: 2,
    color: "white",
    moves: [],
    status: "playing",
    reason: null,
    rating_change: null,
    fen: START_FEN,
    rating: 1200,
    ...over,
  });

  it("opens the New game panel when there is no game to carry on", async () => {
    fakeServer({ "GET /games/current": { body: { game: null } } });
    render(<Game mode="bot" playerName="Night Pool" />);
    const panel = await screen.findByRole("dialog", { name: "New game" });
    expect(within(panel).getByRole("link", { name: "Back to menu" })).toBeTruthy();
    expect(within(panel).getByText(/Rated/)).toBeTruthy();
  });

  it("carries on with an unfinished game", async () => {
    fakeServer({ "GET /games/current": { body: { game: game({ moves: ["e2e4", "e7e5"] }) } } });
    render(<Game mode="bot" playerName="Night Pool" />);
    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Moves" }).textContent).toBe("Moves1.e4e5");
  });

  it("starts a rated game and gets the bot's reply to your move", async () => {
    const fetchMock = fakeServer({
      "GET /games/current": { body: { game: null } },
      "POST /games": { status: 201, body: game({ level: 3 }) },
      "POST /games/1/moves": {
        body: { game: game({ level: 3, moves: ["e2e4", "e7e5"], fen: AFTER_E5 }), reply: "e7e5" },
      },
    });
    render(<Game mode="bot" playerName="Night Pool" />);
    await screen.findByRole("dialog", { name: "New game" });
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    await screen.findByText("KhanalBot · Hard");
    expect(callsTo(fetchMock, "POST", "/games")).toEqual([{ level: 3, side: "white" }]);

    vi.mocked(waitForBot).mockClear();
    click("e2");
    click("e4");
    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    expect(waitForBot).toHaveBeenCalledTimes(1);
    expect(callsTo(fetchMock, "POST", "/games/1/moves")).toEqual([{ move: "e2e4" }]);
    expect(fetchMock.mock.calls.every(([, init]) => init?.credentials === "include")).toBe(true);
    expect(screen.getByRole("region", { name: "Moves" }).textContent).toBe("Moves1.e4e5");
  });

  it("lets the bot open when you play Black", async () => {
    fakeServer({
      "GET /games/current": { body: { game: null } },
      "POST /games": { status: 201, body: game({ color: "black", moves: ["e2e4"], fen: AFTER_E4 }) },
    });
    render(<Game mode="bot" playerName="Night Pool" />);
    await screen.findByRole("dialog", { name: "New game" });
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    await waitFor(() => expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn"));
    // Black at the bottom: the first square drawn is h1.
    expect(document.querySelector(".square")?.getAttribute("aria-label")).toBe("h1, white rook");
  });

  it("shows the result and your new rating when the game ends", async () => {
    // 1. f3 e5, and 2. g4 lets the bot mate with Qh4#.
    fakeServer({
      "GET /games/current": { body: { game: game({ moves: ["f2f3", "e7e5"] }) } },
      "POST /games/1/moves": {
        body: {
          game: game({
            moves: ["f2f3", "e7e5", "g2g4", "d8h4"],
            status: "lost",
            reason: "checkmate",
            rating: 1184,
            rating_change: -16,
          }),
          reply: "d8h4",
        },
      },
    });
    render(<Game mode="bot" playerName="Night Pool" />);
    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    click("g2");
    click("g4");
    await screen.findByText("Checkmate: KhanalBot wins");
    expect(screen.getByText("Rating 1184 (-16)")).toBeTruthy();
  });

  it("asks before resigning, then goes home; no undo", async () => {
    const fetchMock = fakeServer({
      "GET /games/current": { body: { game: game() } },
      "POST /games/1/resign": {
        body: game({ status: "lost", reason: "resignation", rating: 1184, rating_change: -16 }),
      },
    });
    render(<Game mode="bot" playerName="Night Pool" />);
    const resign = await screen.findByRole("button", { name: "Resign" });
    await waitFor(() => expect((resign as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    window.location.hash = "#play";
    fireEvent.click(resign);
    const dialog = screen.getByRole("alertdialog", { name: "Resign?" });
    expect(within(dialog).getByText(/Are you sure you want to resign\?/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep playing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo(fetchMock, "POST", "/games/1/resign")).toHaveLength(0);

    fireEvent.click(resign);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Resign" }));
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(callsTo(fetchMock, "POST", "/games/1/resign")).toHaveLength(1);
  });

  it("warns that a new game counts as a loss", async () => {
    fakeServer({ "GET /games/current": { body: { game: game({ moves: ["e2e4", "e7e5"] }) } } });
    render(<Game mode="bot" playerName="Night Pool" />);
    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "New game" }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(screen.getByText(/counts as a loss/)).toBeTruthy();
  });

  it("greets you and answers your chat messages", async () => {
    fakeServer({ "GET /games/current": { body: { game: game() } } });
    render(<Game mode="bot" playerName="Night Pool" />);
    await waitFor(() => expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "GG" }));
    expect(document.querySelector(".chat-msg.you")?.textContent).toBe("Night PoolGG");
    await waitFor(() => expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(2));
  });

  it("takes your move back and asks you to sign in when the session has ended", async () => {
    fakeServer({
      "GET /games/current": { body: { game: game() } },
      "POST /games/1/moves": { status: 401 },
    });
    render(<Game mode="bot" playerName="Night Pool" />);
    await screen.findByText("KhanalBot · Medium");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("White to move"));
    click("e2");
    click("e4");
    await screen.findByText(/Your sign-in has ended/);
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });
});
