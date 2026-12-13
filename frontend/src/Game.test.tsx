import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Game", () => {
  it("starts with White to move and the pieces in place", () => {
    render(<Game mode="friend" playerName="Night Pool" />);
    expect(screen.getByRole("status").textContent).toBe("White to move");
    expect(screen.getByRole("button", { name: "e1, white king" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "d8, black queen" })).toBeTruthy();
  });

  it("sends the move to the backend and shows the new position", async () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game mode="friend" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));

    await screen.findByRole("button", { name: "e4, white pawn" });
    expect(screen.getByRole("status").textContent).toBe("Black to move");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/move");
    expect(JSON.parse(init.body)).toEqual({ fen: START_FEN, move: "e2e4" });
  });

  it("keeps the position when the backend says the move is illegal", async () => {
    answer({ valid: false, error: "illegal move" });
    render(<Game mode="friend" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e5" }));

    await screen.findByText("That move is not legal.");
    expect(screen.getByRole("button", { name: "e2, white pawn" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("White to move");
  });

  it("says so when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<Game mode="friend" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await waitFor(() =>
      expect(screen.getByText("Could not reach the server. Try again.")).toBeTruthy(),
    );
  });

  it("does not ask the backend when the other side's piece is clicked first", () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game mode="friend" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e7, black pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e5" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("has no chat in a game between two people on one device", () => {
    render(<Game mode="friend" playerName="Night Pool" />);
    expect(screen.queryByRole("region", { name: "Chat" })).toBeNull();
    expect(screen.getByRole("region", { name: "Moves" })).toBeTruthy();
  });

  it("flips the board so Black is at the bottom", () => {
    render(<Game mode="friend" playerName="Night Pool" />);
    const first = () => screen.getAllByRole("button").find((b) => b.classList.contains("square"));
    expect(first()?.getAttribute("aria-label")).toBe("a8, black rook");
    fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    expect(first()?.getAttribute("aria-label")).toBe("h1, white rook");
  });

  it("undoes the last move without asking the backend", async () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game mode="friend" playerName="Night Pool" />);
    const undo = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await screen.findByRole("button", { name: "e4, white pawn" });

    fireEvent.click(undo);
    expect(screen.getByRole("button", { name: "e2, white pawn" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("White to move");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows how the game ended", async () => {
    answer({
      valid: true,
      fen: AFTER_E4,
      game_over: true,
      result: { winner: "white", reason: "checkmate" },
    });
    render(<Game mode="friend" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe("Checkmate: White wins"),
    );
  });
});

describe("Game against the bot", () => {
  function botGame() {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ valid: true, san: "e4", fen: AFTER_E4, game_over: false, result: null }))
      .mockResolvedValueOnce(reply({ move: "e7e5", san: "e5", fen: AFTER_E5, game_over: false, result: null }));
    vi.stubGlobal("fetch", fetchMock);
    render(<Game mode="bot" playerName="Night Pool" />);
    return fetchMock;
  }

  it("names the player and the bot", () => {
    botGame();
    expect(screen.getByText("Night Pool")).toBeTruthy();
    expect(screen.getByText("KhanalBot · Medium")).toBeTruthy();
  });

  it("plays the bot's reply after your move", async () => {
    const fetchMock = botGame();
    fireEvent.click(screen.getByRole("button", { name: "Hard" }));
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));

    await screen.findByRole("button", { name: "e5, black pawn" });
    expect(screen.getByRole("status").textContent).toBe("White to move");
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("http://localhost:8000/bot/move");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ fen: AFTER_E4, level: 3 });
  });

  it("lists the moves and greets you in the chat", async () => {
    botGame();
    expect(screen.getByText("No moves yet.")).toBeTruthy();
    expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await screen.findByRole("button", { name: "e5, black pawn" });

    const moves = screen.getByRole("region", { name: "Moves" });
    expect(moves.textContent).toBe("Moves1.e4e5");
  });

  it("answers your chat messages", async () => {
    botGame();
    fireEvent.click(screen.getByRole("button", { name: "GG" }));
    expect(document.querySelector(".chat-msg.you")?.textContent).toBe("Night PoolGG");
    await waitFor(() => expect(document.querySelectorAll(".chat-msg.bot")).toHaveLength(2));

    fireEvent.change(screen.getByLabelText("Chat message"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(document.querySelectorAll(".chat-msg.you")).toHaveLength(2);
  });

  it("undoes the bot's reply and your move together", async () => {
    botGame();
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await screen.findByRole("button", { name: "e5, black pawn" });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "e2, white pawn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "e7, black pawn" })).toBeTruthy();
  });

  it("asks you to sign in again when the session has ended", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(reply({ valid: true, san: "e4", fen: AFTER_E4, game_over: false, result: null }))
        .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) }),
    );
    render(<Game mode="bot" playerName="Night Pool" />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await screen.findByText(/Your sign-in has ended/);
  });
});
