import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { START_FEN } from "./fen";
import Game from "./Game";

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
  function botGame(first = { move: "e7e5", san: "e5", fen: AFTER_E5 }) {
    const fetchMock = vi.fn().mockResolvedValue(
      reply({ played: { move: "e2e4", san: "e4" }, ...first, game_over: false, result: null }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<Game mode="bot" playerName="Night Pool" />);
    return fetchMock;
  }

  it("opens the New game panel first", () => {
    botGame();
    const panel = screen.getByRole("dialog", { name: "New game" });
    expect(within(panel).getByRole("link", { name: "Back to menu" })).toBeTruthy();
  });

  it("sends your move and gets the bot's reply in one request", async () => {
    const fetchMock = botGame();
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(screen.getByText("KhanalBot · Hard")).toBeTruthy();
    click("e2");
    click("e4");

    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/bot/move");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ fen: START_FEN, level: 3, move: "e2e4" });
    expect(screen.getByRole("region", { name: "Moves" }).textContent).toBe("Moves1.e4e5");
  });

  it("lets the bot open when you play Black", async () => {
    const fetchMock = botGame({ move: "e2e4", san: "e4", fen: AFTER_E4 });
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    await waitFor(() => expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ fen: START_FEN, level: 2 });
    // Black at the bottom: the first square drawn is h1.
    expect(document.querySelector(".square")?.getAttribute("aria-label")).toBe("h1, white rook");
  });

  it("undoes the bot's reply and your move together", async () => {
    botGame();
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    click("e2");
    click("e4");
    await waitFor(() => expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
    expect(square("e7").getAttribute("aria-label")).toBe("e7, black pawn");
  });

  it("greets you and answers your chat messages", async () => {
    botGame();
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "GG" }));
    expect(document.querySelector(".chat-msg.you")?.textContent).toBe("Night PoolGG");
    await waitFor(() => expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(2));
  });

  it("asks you to sign in again when the session has ended", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    render(<Game mode="bot" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    click("e2");
    click("e4");
    await screen.findByText(/Your sign-in has ended/);
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
  });
});
