import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { START_FEN } from "./fen";
import Game from "./Game";

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

function answer(body: object) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => body });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Game", () => {
  it("starts with White to move and the pieces in place", () => {
    render(<Game />);
    expect(screen.getByRole("status").textContent).toBe("White to move");
    expect(screen.getByRole("button", { name: "e1, white king" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "d8, black queen" })).toBeTruthy();
  });

  it("sends the move to the backend and shows the new position", async () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game />);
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
    render(<Game />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e5" }));

    await screen.findByText("That move is not legal.");
    expect(screen.getByRole("button", { name: "e2, white pawn" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("White to move");
  });

  it("says so when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<Game />);
    fireEvent.click(screen.getByRole("button", { name: "e2, white pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e4" }));
    await waitFor(() =>
      expect(screen.getByText("Could not reach the server. Try again.")).toBeTruthy(),
    );
  });

  it("does not ask the backend when the other side's piece is clicked first", () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game />);
    fireEvent.click(screen.getByRole("button", { name: "e7, black pawn" }));
    fireEvent.click(screen.getByRole("button", { name: "e5" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("flips the board so Black is at the bottom", () => {
    render(<Game />);
    const first = () => screen.getAllByRole("button").find((b) => b.classList.contains("square"));
    expect(first()?.getAttribute("aria-label")).toBe("a8, black rook");
    fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    expect(first()?.getAttribute("aria-label")).toBe("h1, white rook");
  });

  it("undoes the last move without asking the backend", async () => {
    const fetchMock = answer({ valid: true, fen: AFTER_E4, game_over: false });
    render(<Game />);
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
});
