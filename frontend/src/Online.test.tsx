import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Challenge, OnlineGame as Game } from "./api";
import App from "./App";
import { callsTo, fakeServer, fakeSocket, FakeSocket } from "./fakeServer";
import { live, liveUrl } from "./live";
import Notices from "./Notices";
import Online, { JoinChallenge } from "./Online";
import OnlineGame from "./OnlineGame";
import PlayMenu from "./PlayMenu";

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

const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  code: "abcdefghijklmnop",
  challenger: ANN,
  opponent: { ...ME, rating: 1200 },
  color: "random",
  status: "open",
  game_id: null,
  created_at: "2026-12-14T00:00:00Z",
  rematch_of: null,
  clock: null,
  ...over,
});

const square = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });

// Start the live socket and open it, as if the server said hello.
async function connect() {
  live.start();
  await act(async () => FakeSocket.last().open());
  return FakeSocket.last();
}

// With fake timers, React's effects wait for the timers to move: let
// them run before the test moves the time on.
async function settle() {
  await act(async () => vi.advanceTimersByTime(0));
}

async function serverSays(socket: FakeSocket, message: object) {
  await act(async () => socket.receive(message));
}

beforeEach(() => {
  fakeSocket();
});

afterEach(() => {
  cleanup();
  live.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.location.hash = "";
  localStorage.clear();
});

describe("The live socket", () => {
  it("uses the site's own address, encrypted on https", () => {
    expect(liveUrl()).toBe("ws://localhost:8000/ws");
  });

  it("joins the games again after a reconnect", async () => {
    vi.useFakeTimers();
    const socket = await connect();
    live.join(3);
    expect(socket.sent).toEqual([{ type: "join", game: 3 }]);
    act(() => socket.drop());
    expect(live.status).toBe("connecting");
    act(() => vi.advanceTimersByTime(1000));
    const again = FakeSocket.last();
    expect(again).not.toBe(socket);
    act(() => again.open());
    expect(again.sent).toEqual([{ type: "join", game: 3 }]);
  });

  it("does not retry when the server refuses the session", async () => {
    vi.useFakeTimers();
    const socket = await connect();
    act(() => socket.drop(1008));
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeSocket.made).toHaveLength(1);
    expect(live.status).toBe("off");
  });
});

describe("An online game", () => {
  function setup(over: Partial<Game> = {}) {
    const fetchMock = fakeServer({
      "GET /online-games/3": { body: game(over) },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "none" } },
    });
    return fetchMock;
  }

  it("joins the game and sends your move with how many moves you have seen", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    expect(socket.sent).toContainEqual({ type: "join", game: 3 });
    fireEvent.click(square("e2"));
    fireEvent.click(square("e4"));
    expect(square("e4").getAttribute("aria-label")).toBe("e4, white pawn");
    expect(socket.sent).toContainEqual({ type: "move", game: 3, move: "e2e4", ply: 0 });
    expect(screen.getByRole("status").textContent).toBe("Sending your move…");

    // The server confirms, then Ann answers.
    await serverSays(socket, { type: "game", game: game({ moves: ["e2e4"], turn: "black" }), presence: { white: true, black: true } });
    expect(screen.getByRole("status").textContent).toBe("Ann Example to move");
    await serverSays(socket, {
      type: "game",
      game: game({ moves: ["e2e4", "e7e5"] }),
      presence: { white: true, black: true },
      last: { move: "e7e5", by: 9 },
    });
    expect(square("e5").getAttribute("aria-label")).toBe("e5, black pawn");
    expect(screen.getByRole("region", { name: "Moves" }).textContent).toBe("Moves1.e4e5");
  });

  it("takes your move back when the server refuses it", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    fireEvent.click(square("e2"));
    fireEvent.click(square("e4"));
    await serverSays(socket, { type: "error", game: 3, detail: "the board is out of date" });
    expect(square("e2").getAttribute("aria-label")).toBe("e2, white pawn");
    expect(screen.getByText("the board is out of date")).toBeTruthy();
  });

  it("locks the board while it is the other player's turn", async () => {
    setup({ moves: ["e2e4"], turn: "black" });
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Ann Example to move");
    fireEvent.click(square("d2"));
    fireEvent.click(square("d4"));
    expect(socket.sent.filter((m) => m.type === "move")).toEqual([]);
  });

  it("passes chat both ways and says it is not saved", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    expect(screen.getByText("Sent over an encrypted connection and never saved.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Chat message"), { target: { value: "good luck" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(socket.sent).toContainEqual({ type: "chat", game: 3, text: "good luck" });
    await serverSays(socket, { type: "chat", game: 3, id: 1, from: 9, name: "Ann Example", text: "you too" });
    const line = document.querySelector(".chat-msg.them");
    expect(line?.textContent).toBe("Ann Exampleyou too");
  });

  it("shows a draw offer and answers it", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    await serverSays(socket, { type: "game", game: game({ draw_offer: "black" }), presence: { white: true, black: true } });
    const offer = screen.getByText("Ann Example offers a draw.").parentElement!;
    fireEvent.click(within(offer).getByRole("button", { name: "Accept" }));
    expect(socket.sent).toContainEqual({ type: "draw", game: 3, action: "accept" });
  });

  it("asks before resigning, then goes home", async () => {
    setup();
    const socket = await connect();
    window.location.hash = "#online/3";
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    fireEvent.click(screen.getByRole("button", { name: "Resign" }));
    expect(screen.getByRole("alertdialog", { name: "Resign?" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(socket.sent.some((m) => m.type === "resign")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Resign" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Resign" }));
    expect(socket.sent).toContainEqual({ type: "resign", game: 3 });
    expect(window.location.hash).toBe("");
  });

  it("shows the result and your new rating", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    await serverSays(socket, {
      type: "game",
      game: game({
        status: "finished",
        winner: "black",
        reason: "resignation",
        white: { ...ME, rating: 1184 },
        white_change: -16,
        black_change: 16,
      }),
      presence: { white: true, black: true },
    });
    expect(screen.getByRole("status").textContent).toBe("Resignation: Ann Example wins");
    expect(screen.getByText("Rating 1184 (-16)")).toBeTruthy();
  });

  const resigned = { status: "finished" as const, winner: "black" as const, reason: "resignation" };

  it("asks for a rematch and opens the new game when it is accepted", async () => {
    const asked = challenge({ challenger: { ...ME, rating: 1184 }, opponent: ANN, color: "black", rematch_of: 3 });
    const fetchMock = fakeServer({
      "GET /online-games/3": { body: game(resigned) },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "friends" } },
      "GET /challenges": { body: { incoming: [], outgoing: [] } },
      "POST /online-games/3/rematch": { body: { challenge: asked } },
    });
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    fireEvent.click(await screen.findByRole("button", { name: "Rematch" }));
    expect(await screen.findByText("Rematch asked. Waiting for Ann Example.")).toBeTruthy();
    expect(callsTo(fetchMock, "POST", "/online-games/3/rematch")).toHaveLength(1);
    expect((screen.getByRole("button", { name: "Rematch asked" }) as HTMLButtonElement).disabled).toBe(true);

    await serverSays(socket, { type: "challenge_accepted", code: asked.code, game: game({ id: 31 }), by: ANN });
    expect(window.location.hash).toBe("#online/31");
  });

  it("shows the other player's rematch and accepts it", async () => {
    fakeServer({
      "GET /online-games/3": { body: game(resigned) },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "friends" } },
      "GET /challenges": { body: { incoming: [], outgoing: [] } },
      "POST /online-games/3/rematch": { body: { game: game({ id: 32 }) } },
    });
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByRole("button", { name: "Rematch" });
    await serverSays(socket, { type: "challenge", challenge: challenge({ rematch_of: 3 }) });
    expect(screen.getByText("Ann Example wants a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept rematch" }));
    await waitFor(() => expect(window.location.hash).toBe("#online/32"));
  });

  it("finds a rematch asked while the game was closed, and declines it", async () => {
    const fetchMock = fakeServer({
      "GET /online-games/3": { body: game(resigned) },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "friends" } },
      "GET /challenges": { body: { incoming: [challenge({ rematch_of: 3 })], outgoing: [] } },
      "DELETE /challenges/abcdefghijklmnop": { status: 204 },
    });
    await connect();
    render(<OnlineGame id={3} me={ME} />);
    expect(await screen.findByText("Ann Example wants a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(callsTo(fetchMock, "DELETE", "/challenges/abcdefghijklmnop")).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Rematch" })).toBeTruthy();
  });

  it("says when the other player declines your rematch", async () => {
    fakeServer({
      "GET /online-games/3": { body: game(resigned) },
      "GET /users/9": { body: { ...ANN, wins: 0, losses: 0, draws: 0, friend_status: "friends" } },
      "GET /challenges": {
        body: { incoming: [], outgoing: [challenge({ challenger: { ...ME, rating: 1184 }, opponent: ANN, rematch_of: 3 })] },
      },
    });
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Rematch asked. Waiting for Ann Example.");
    await serverSays(socket, {
      type: "challenge_closed",
      challenge: challenge({ challenger: { ...ME, rating: 1184 }, opponent: ANN, rematch_of: 3, status: "declined" }),
    });
    expect(screen.getByText("Ann Example declined the rematch.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rematch" })).toBeTruthy();
  });

  const timed = (over: Partial<NonNullable<Game["clock"]>> = {}) => ({
    clock: { control: "5+3" as const, initial: 300_000, increment: 3_000, white: 65_000, black: 21_000, running: "black" as const, ...over },
  });

  it("runs the clock of the side to move", async () => {
    setup({ moves: ["e2e4", "e7e5", "g1f3"], turn: "black", ...timed() });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await connect();
    render(<OnlineGame id={3} me={ME} />);
    const mine = await screen.findByRole("timer", { name: "Night Pool's clock" });
    const theirs = screen.getByRole("timer", { name: "Ann Example's clock" });
    expect(mine.textContent).toBe("1:05");
    expect(theirs.textContent).toBe("0:21");
    expect(theirs.className).toContain("running");
    await settle();
    await act(async () => vi.advanceTimersByTime(2_000));
    expect(theirs.textContent).toBe("0:19");
    expect(theirs.className).toContain("low");
    expect(mine.textContent).toBe("1:05");
  });

  it("asks the server to check when the other side's time is up", async () => {
    setup({ moves: ["e2e4", "e7e5", "g1f3"], turn: "black", ...timed({ black: 1_000 }) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByRole("timer", { name: "Ann Example's clock" });
    await settle();
    expect(socket.sent).not.toContainEqual({ type: "flag", game: 3 });
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(screen.getByRole("timer", { name: "Ann Example's clock" }).textContent).toBe("0:00.0");
    expect(socket.sent.filter((m) => m.type === "flag")).toEqual([{ type: "flag", game: 3 }]);

    await serverSays(socket, {
      type: "game",
      game: game({ moves: ["e2e4", "e7e5", "g1f3"], turn: "black", status: "finished", winner: "white", reason: "timeout", ...timed({ black: 0, running: null }) }),
      presence: { white: true, black: true },
    });
    expect(screen.getByRole("status").textContent).toBe("Out of time: you win");
  });

  it("shows no clock in an untimed game", async () => {
    setup();
    await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("shows who is online and lets you add the opponent as a friend", async () => {
    setup();
    const socket = await connect();
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    await serverSays(socket, { type: "presence", game: 3, presence: { white: true, black: true } });
    expect(document.querySelectorAll(".player .presence.on")).toHaveLength(2);
    expect(await screen.findByRole("button", { name: "Add Ann Example as a friend" })).toBeTruthy();
  });

  it("offers Claim the win a minute after the other player leaves", async () => {
    setup();
    const socket = await connect();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<OnlineGame id={3} me={ME} />);
    await screen.findByText("Your move");
    expect(screen.queryByText("Claim the win")).toBeNull();
    await act(async () => vi.advanceTimersByTime(65_000));
    fireEvent.click(screen.getByRole("button", { name: "Claim the win" }));
    expect(socket.sent).toContainEqual({ type: "claim", game: 3 });
  });
});

describe("Online play screen", () => {
  it("challenges a friend and makes a link with a QR code", async () => {
    const fetchMock = fakeServer({
      "GET /friends": { body: { friends: [{ ...ANN, online: true }], incoming: [], outgoing: [] } },
      "GET /challenges": { body: { incoming: [], outgoing: [] } },
      "GET /online-games": { body: { games: [] } },
      "POST /challenges": { status: 201, body: challenge({ challenger: { ...ME, rating: 1200 }, opponent: null }) },
    });
    await connect();
    render(<Online />);
    expect(await screen.findByText("online")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Challenge Ann Example" }));
    await screen.findByText("Challenge sent to Ann Example.");
    fireEvent.click(screen.getByRole("button", { name: "5 min + 3 s" }));
    fireEvent.click(screen.getByRole("button", { name: "Make a challenge link" }));
    const box = (await screen.findByLabelText("Challenge link")) as HTMLInputElement;
    expect(box.value).toBe("http://localhost:3000/#join/abcdefghijklmnop");
    expect(screen.getByRole("img", { name: /QR code for the challenge link/ })).toBeTruthy();
    expect(callsTo(fetchMock, "POST", "/challenges")).toEqual([
      { opponent_id: 9, color: "black", clock: null },
      { opponent_id: null, color: "black", clock: "5+3" },
    ]);
  });

  it("opens the game when your challenge is accepted", async () => {
    fakeServer({
      "GET /friends": { body: { friends: [], incoming: [], outgoing: [] } },
      "GET /challenges": { body: { incoming: [], outgoing: [] } },
      "GET /online-games": { body: { games: [] } },
    });
    const socket = await connect();
    render(<Online />);
    await screen.findByText(/No friends yet/);
    await serverSays(socket, { type: "challenge_accepted", code: "x", game: game({ id: 12 }), by: ANN });
    expect(window.location.hash).toBe("#online/12");
  });

  it("accepts a challenge link", async () => {
    const fetchMock = fakeServer({
      "GET /challenges/abcdefghijklmnop": { body: challenge({ opponent: null, color: "white" }) },
      "POST /challenges/abcdefghijklmnop/accept": { body: game({ id: 21 }) },
    });
    render(<JoinChallenge code="abcdefghijklmnop" me={ME} />);
    expect(await screen.findByText(/You play Black/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(window.location.hash).toBe("#online/21"));
    expect(callsTo(fetchMock, "POST", "/challenges/abcdefghijklmnop/accept")).toHaveLength(1);
  });
});

describe("Live news", () => {
  it("names the clock of a timed challenge", async () => {
    const socket = await connect();
    render(<Notices me={ME} hash="#" />);
    await serverSays(socket, { type: "challenge", challenge: challenge({ clock: "3+2" }) });
    expect(screen.getByText("Ann Example challenges you to a 3+2 game.")).toBeTruthy();
  });

  it("shows a challenge on any screen and accepts it", async () => {
    fakeServer({ "POST /challenges/abcdefghijklmnop/accept": { body: game({ id: 30 }) } });
    const socket = await connect();
    render(<Notices me={ME} hash="#leaderboard" />);
    await serverSays(socket, { type: "challenge", challenge: challenge() });
    expect(screen.getByText("Ann Example challenges you to a game.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(window.location.hash).toBe("#online/30"));
  });

  it("leaves a rematch to the game screen it belongs to", async () => {
    const socket = await connect();
    render(<Notices me={ME} hash="#online/3" />);
    await serverSays(socket, { type: "challenge", challenge: challenge({ rematch_of: 3 }) });
    expect(screen.queryByText("Ann Example wants a rematch.")).toBeNull();
    await serverSays(socket, { type: "challenge", challenge: challenge({ code: "zzzzzzzzzzzzzzzz", rematch_of: 4 }) });
    expect(screen.getByText("Ann Example wants a rematch.")).toBeTruthy();
  });

  it("says when it is your move in a game you are not looking at", async () => {
    const socket = await connect();
    render(<Notices me={ME} hash="#" />);
    await serverSays(socket, { type: "game", game: game({ moves: ["e2e4", "e7e5"] }), presence: {}, last: { by: 9 } });
    expect(screen.getByText("Your move against Ann Example.")).toBeTruthy();
    // Your own moves make no news.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await serverSays(socket, { type: "game", game: game({ moves: ["e2e4"] }), presence: {}, last: { by: 5 } });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("The app", () => {
  it("opens the socket after sign-in", async () => {
    fakeServer({
      "GET /me": { body: ME },
      "GET /users/5": { body: { ...ME, rating: 1200, wins: 0, losses: 0, draws: 0, friend_status: "self" } },
      "GET /me/home": { body: { joined: "2026-12-01T10:00:00Z", friends: 0, total_games: 0, games: [] } },
    });
    render(<App />);
    expect(await screen.findByText(/No finished games yet/)).toBeTruthy();
    expect(FakeSocket.made).toHaveLength(1);
  });

  it("keeps a challenge link for after sign-in", async () => {
    fakeServer({ "GET /me": { status: 401 } });
    window.location.hash = "#join/abcdefghijklmnop";
    render(<App />);
    expect(await screen.findByText("Sign in to accept this challenge.")).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem("kc-after-sign-in")).toBe("#join/abcdefghijklmnop"));
    expect(FakeSocket.made).toHaveLength(0);
  });
});

describe("Start game", () => {
  it("finds a random opponent at the clock you pick and opens the game", async () => {
    const socket = await connect();
    render(<PlayMenu />);
    fireEvent.click(screen.getByRole("button", { name: /10 min \+ 0 s/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Clock" })).getByRole("button", { name: /5\+3/ }));
    expect(localStorage.getItem("kc-clock")).toBe("5+3");
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(socket.sent).toContainEqual({ type: "seek", clock: "5+3" });
    expect(screen.getByText(/Finding an opponent for 5\+3/)).toBeTruthy();
    await serverSays(socket, { type: "matched", game: game({ id: 44 }) });
    expect(window.location.hash).toBe("#online/44");
  });

  it("leaves the queue on Cancel and when you leave the screen", async () => {
    const socket = await connect();
    const view = render(<PlayMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(socket.sent).toContainEqual({ type: "seek", clock: "10+0" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(socket.sent.filter((m) => m.type === "unseek")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Start game" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    view.unmount();
    expect(socket.sent.filter((m) => m.type === "unseek")).toHaveLength(2);
  });

  it("says when it is not connected", async () => {
    render(<PlayMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(screen.getByText("Not connected. Wait a moment and try again.")).toBeTruthy();
  });
});
