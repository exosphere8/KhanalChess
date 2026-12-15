import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnlineGame as Game } from "./api";
import { eloChange, signed, stakes } from "./elo";
import { fakeServer, fakeSocket, FakeSocket } from "./fakeServer";
import FunFacts, { FACT_EVERY_MS } from "./FunFacts";
import { FUN_FACTS, shuffled } from "./funFacts";
import { live } from "./live";
import OnlineGame from "./OnlineGame";
import { resetSettings, setSetting } from "./settings";

const ME = { id: 5, display_name: "Night Pool" };
const ANN = { id: 9, display_name: "Ann Example", rating: 1250 };

const game = (over: Partial<Game> = {}): Game => ({
  id: 3,
  white: { ...ME, rating: 1200 },
  black: ANN,
  moves: [],
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  turn: "white",
  status: "playing",
  winner: null,
  reason: null,
  draw_offer: null,
  white_change: null,
  black_change: null,
  clock: null,
  ...over,
});

afterEach(() => {
  cleanup();
  live.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  resetSettings();
});

describe("Rating maths", () => {
  it("matches the server's Elo with K = 32", () => {
    expect(stakes(1200, 1200)).toEqual({ win: 16, draw: 0, loss: -16 });
    // Against a stronger player, a win is worth more and a loss costs less.
    expect(stakes(1200, 1250)).toEqual({ win: 18, draw: 2, loss: -14 });
  });

  it("gives what the server gives far apart and between equals", () => {
    expect(eloChange(1500, 1500, 0.5)).toBe(0);
    expect(eloChange(1500, 1100, 1)).toBe(3);
    expect(eloChange(1100, 1500, 1)).toBe(29);
  });

  it("never takes a rating below 100", () => {
    expect(eloChange(110, 110, 0)).toBe(-10);
    expect(eloChange(100, 100, 0)).toBe(0);
  });

  it("writes the change with a sign", () => {
    expect([signed(16), signed(0), signed(-14)]).toEqual(["+16", "0", "−14"]);
  });
});

describe("Fun facts", () => {
  it("are all different and mention the big names and numbers", () => {
    const texts = FUN_FACTS.map((f) => f.text);
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.length).toBeGreaterThanOrEqual(25);
    const all = texts.join(" ");
    for (const word of ["Magnus Carlsen", "Hikaru Nakamura", "quintillion", "10¹²⁰"]) expect(all).toContain(word);
  });

  it("shuffle into a new order without losing any", () => {
    const order = shuffled(FUN_FACTS, () => 0);
    expect(order).not.toEqual(FUN_FACTS);
    expect([...order].sort((a, b) => a.text.localeCompare(b.text))).toEqual(
      [...FUN_FACTS].sort((a, b) => a.text.localeCompare(b.text)),
    );
  });

  it("change every 30 seconds, or when you ask", () => {
    vi.useFakeTimers();
    render(<FunFacts />);
    const text = () => document.querySelector(".fun-fact-text")!.textContent;
    const first = text();
    fireEvent.click(screen.getByRole("button", { name: "Another fact" }));
    const second = text();
    expect(second).not.toBe(first);
    act(() => vi.advanceTimersByTime(FACT_EVERY_MS));
    expect(text()).not.toBe(second);
  });
});

describe("An online game", () => {
  beforeEach(() => {
    fakeSocket();
    fakeServer({
      "GET /online-games/3": { body: game() },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "none" } },
    });
  });

  async function open() {
    live.start();
    await act(async () => FakeSocket.last().open());
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    return FakeSocket.last();
  }

  it("shows both ratings, what the game is worth, and a fun fact", async () => {
    await open();
    expect(screen.getByLabelText("rating 1200")).toBeTruthy();
    expect(screen.getByLabelText("rating 1250")).toBeTruthy();
    const worth = screen.getByRole("group", { name: "What this game can do to your rating" });
    expect(worth.textContent).toBe("Your rating 1200Win +18Draw +2Loss −14");
    expect(screen.getByRole("complementary", { name: "Did you know?" })).toBeTruthy();
  });

  it("puts the stakes and the facts away when the game ends", async () => {
    const socket = await open();
    await act(async () =>
      socket.receive({
        type: "game",
        game: game({ status: "finished", winner: "white", reason: "resignation", white: { ...ME, rating: 1218 }, white_change: 18, black_change: -18 }),
        presence: { white: true, black: true },
      }),
    );
    expect(screen.queryByRole("group", { name: "What this game can do to your rating" })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Did you know?" })).toBeNull();
    expect(screen.getByLabelText("rating 1218")).toBeTruthy();
  });

  it("leaves the facts out when you turn them off in Settings", async () => {
    setSetting("funFacts", false);
    await open();
    expect(screen.queryByRole("complementary", { name: "Did you know?" })).toBeNull();
    expect(screen.getByRole("group", { name: "What this game can do to your rating" })).toBeTruthy();
  });
});
