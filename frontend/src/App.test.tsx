import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { callsTo, fakeServer, fakeSocket } from "./fakeServer";
import { live } from "./live";

beforeEach(() => {
  fakeSocket();
});

function signedIn(user: object | null) {
  const fetchMock = vi.fn().mockResolvedValue(
    user
      ? { ok: true, status: 200, json: async () => user }
      : { ok: false, status: 401, json: async () => ({}) },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

afterEach(() => {
  cleanup();
  live.stop();
  vi.unstubAllGlobals();
  window.location.hash = "";
  localStorage.clear();
});

describe("App when signed out", () => {
  it("asks you to sign in before playing", async () => {
    signedIn(null);
    render(<App />);
    const signIn = await screen.findByRole("link", { name: "Sign in to play" });
    expect(signIn.getAttribute("href")).toBe("http://localhost:8000/auth/google/login");
    expect(screen.queryByRole("link", { name: "Play" })).toBeNull();
  });

  it("greets you with the hovering bishop", async () => {
    signedIn(null);
    render(<App />);
    expect(await screen.findByRole("img", { name: "KhanalChess bishop" })).toBeTruthy();
  });

  it("keeps the game closed even when #play is typed", async () => {
    signedIn(null);
    render(<App />);
    await go("#play");
    await screen.findByRole("link", { name: "Sign in to play" });
    expect(screen.queryByRole("grid", { name: "Chess board" })).toBeNull();
  });

  it("opens About Us with the support contacts", async () => {
    signedIn(null);
    render(<App />);
    await go("#about");
    expect(screen.getByRole("heading", { name: "About KhanalChess" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "khanalchess.0001@gmail.com" }).getAttribute("href"))
      .toBe("mailto:khanalchess.0001@gmail.com");
    expect(screen.getByRole("link", { name: "+977 986 319 1775" }).getAttribute("href"))
      .toBe("https://wa.me/9779863191775");
    expect(screen.getByText(/Thank you for choosing KhanalChess/)).toBeTruthy();
  });
});

describe("App when signed in", () => {
  const ME = { id: 5, display_name: "Night Pool" };
  const player = (over: object = {}) => ({
    id: 5,
    display_name: "Night Pool",
    rating: 1216,
    wins: 3,
    losses: 1,
    draws: 0,
    friend_status: "self",
    ...over,
  });
  const signedInServer = (routes: Parameters<typeof fakeServer>[0] = {}) =>
    fakeServer({
      "GET /me": { body: ME },
      "GET /users/5": { body: player() },
      "GET /me/home": { body: home },
      "GET /online-games": { body: { games: [] } },
      ...routes,
    });
  const home = {
    joined: "2026-12-01T10:00:00Z",
    friends: 2,
    total_games: 4,
    games: [
      {
        kind: "online",
        id: 31,
        opponent: { id: 9, display_name: "Ann Example", rating: 1250 },
        clock: "5+3",
        result: "won",
        reason: "checkmate",
        rating_change: 17,
        finished_at: "2026-12-14T10:00:00Z",
      },
      {
        kind: "bot",
        id: 7,
        opponent: { id: null, display_name: "KhanalBot Hard", rating: 1600 },
        clock: null,
        result: "lost",
        reason: "resignation",
        rating_change: -5,
        finished_at: "2026-12-13T10:00:00Z",
      },
    ],
  };

  it("opens Home with your numbers, your history and the tab bar", async () => {
    const fetchMock = signedInServer();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Night Pool" })).toBeTruthy();
    expect(await screen.findByText("1216")).toBeTruthy();
    expect(screen.getByText("1 Dec 2026")).toBeTruthy();
    const history = screen.getByRole("link", { name: "Review your game against Ann Example" });
    expect(history.getAttribute("href")).toBe("#review/online/31");
    expect(screen.getByRole("link", { name: "Review your game against KhanalBot Hard" })).toBeTruthy();
    expect(screen.getByText("+17")).toBeTruthy();
    expect(screen.getByText("KhanalBot Hard")).toBeTruthy();
    expect(screen.getByLabelText("Lost")).toBeTruthy();

    const tabs = within(screen.getByRole("navigation", { name: "Main" }));
    expect(tabs.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    expect(tabs.getByRole("link", { name: "Play" }).getAttribute("href")).toBe("#new");
    expect(tabs.getByRole("link", { name: "Friends" }).getAttribute("href")).toBe("#friends");
    expect(tabs.getByRole("link", { name: "Ranks" }).getAttribute("href")).toBe("#leaderboard");
    expect(tabs.getByRole("link", { name: "More" }).getAttribute("href")).toBe("#more");
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:8000/me");
  });

  it("offers the ways to play on the Play tab", async () => {
    signedInServer();
    window.location.hash = "#new";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "New game" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start game" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Play KhanalBot" }).getAttribute("href")).toBe("#play");
    expect(screen.getByRole("link", { name: "Play a friend online" }).getAttribute("href")).toBe("#online");
    expect(screen.getByRole("link", { name: "Play on this device" }).getAttribute("href")).toBe("#play-friend");
  });

  it("opens the bot game from PLAY and goes back to the menu", async () => {
    signedInServer({ "GET /games/current": { body: { game: null } } });
    render(<App />);
    await screen.findByRole("heading", { name: "Night Pool" });
    await go("#play");
    expect(screen.getByRole("grid", { name: "Chess board" })).toBeTruthy();
    expect(await screen.findByRole("group", { name: "Bot level" })).toBeTruthy();
    // The board has the whole screen: no tab bar in a game.
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    await go("");
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeTruthy();
  });

  it("signs out", async () => {
    const fetchMock = signedInServer({ "POST /logout": { status: 204 } });
    render(<App />);
    await screen.findByRole("heading", { name: "Night Pool" });
    await go("#more");
    await act(async () => screen.getByRole("button", { name: "Sign out" }).click());
    expect(await screen.findByRole("link", { name: "Sign in to play" })).toBeTruthy();
    expect(callsTo(fetchMock, "POST", "/logout")).toHaveLength(1);
  });

  it("shows your profile with your record and friend code", async () => {
    signedInServer();
    window.location.hash = "#profile";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Your profile" })).toBeTruthy();
    expect(await screen.findByText("1216")).toBeTruthy();
    expect(screen.getByRole("img", { name: "QR code for http://localhost:3000/#player/5" })).toBeTruthy();
  });

  it("changes your name", async () => {
    const fetchMock = signedInServer({
      "PATCH /me": { body: { id: 5, display_name: "Knight Pool" } },
    });
    window.location.hash = "#profile";
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Change name" }));
    fireEvent.change(screen.getByLabelText("Your name on KhanalChess"), { target: { value: "Knight Pool" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "Knight Pool" })).toBeTruthy();
    expect(callsTo(fetchMock, "PATCH", "/me")).toEqual([{ display_name: "Knight Pool" }]);
  });

  it("waits 90 days between name changes", async () => {
    signedInServer({ "GET /me": { body: { ...ME, next_name_change_at: "2027-03-15T10:00:00+00:00" } } });
    window.location.hash = "#profile";
    render(<App />);
    const button = await screen.findByRole("button", { name: "Change name" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("You can change your name again on 15 March 2027.")).toBeTruthy();
  });

  it("says when the server refuses a name change as too soon", async () => {
    signedInServer({
      "PATCH /me": {
        status: 403,
        body: { detail: { message: "you can change your name once every 90 days", next_name_change_at: "2027-03-15T10:00:00+00:00" } },
      },
    });
    window.location.hash = "#profile";
    render(<App />);
    expect(await screen.findByText("You can change your name now. After a change, the next one is 90 days later.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change name" }));
    fireEvent.change(screen.getByLabelText("Your name on KhanalChess"), { target: { value: "Knight Pool" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "You changed your name recently. You can change it again on 15 March 2027.",
    );
  });

  it("opens another player's page and sends a friend request", async () => {
    const fetchMock = signedInServer({
      "GET /users/9": { body: player({ id: 9, display_name: "Ann Example", friend_status: "none" }) },
      "POST /friends/requests": { body: { friend_status: "outgoing" } },
    });
    window.location.hash = "#player/9";
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Add Ann Example as a friend" }));
    expect(await screen.findByText("Request sent")).toBeTruthy();
    expect(callsTo(fetchMock, "POST", "/friends/requests")).toEqual([{ user_id: 9 }]);
  });

  it("lists friends and answers requests", async () => {
    const fetchMock = signedInServer({
      "GET /friends": {
        body: {
          friends: [{ id: 7, display_name: "Bob Friend", rating: 1300 }],
          incoming: [{ id: 8, display_name: "Cid Asker", rating: 1100 }],
          outgoing: [],
        },
      },
      "POST /friends/requests/8/accept": { status: 204 },
    });
    window.location.hash = "#friends";
    render(<App />);
    expect(await screen.findByRole("link", { name: "Bob Friend" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Requests (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Accept Cid Asker's request" }));
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/friends/requests/8/accept")).toHaveLength(1));
  });

  it("finds players by name", async () => {
    signedInServer({
      "GET /friends": { body: { friends: [], incoming: [], outgoing: [] } },
      "GET /users/search?q=ann": {
        body: { players: [player({ id: 9, display_name: "Ann Example", friend_status: "none" })] },
      },
    });
    window.location.hash = "#friends";
    render(<App />);
    fireEvent.click(await screen.findByRole("tab", { name: "Find players" }));
    fireEvent.change(screen.getByPlaceholderText("Search players by name"), { target: { value: "ann" } });
    expect(await screen.findByRole("link", { name: "Ann Example" })).toBeTruthy();
  });

  it("ranks players on the leaderboard and keeps your place", async () => {
    signedInServer({
      "GET /leaderboard": {
        body: {
          players: [{ rank: 1, ...player({ id: 9, display_name: "Ann Example", rating: 1500, friend_status: "friends" }) }],
          me: { rank: 140, ...player() },
        },
      },
    });
    window.location.hash = "#leaderboard";
    render(<App />);
    const rows = await screen.findAllByRole("listitem");
    expect(rows[0].textContent).toContain("1");
    expect(rows[0].textContent).toContain("Ann Example");
    expect(rows.at(-1)?.textContent).toContain("140");
    expect(rows.at(-1)?.className).toContain("mine");
  });
});

describe("A player link before sign-in", () => {
  it("is kept and opened after signing in", async () => {
    signedIn(null);
    window.location.hash = "#player/9";
    const first = render(<App />);
    expect(await screen.findByText("Sign in to see this player and add them as a friend.")).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem("kc-after-sign-in")).toBe("#player/9"));
    first.unmount();

    // Google sends you back to the site's front page.
    window.location.hash = "";
    fakeServer({
      "GET /me": { body: { id: 5, display_name: "Night Pool" } },
      "GET /users/9": {
        body: { id: 9, display_name: "Ann Example", rating: 1200, wins: 0, losses: 0, draws: 0, friend_status: "none" },
      },
    });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Ann Example" })).toBeTruthy();
    expect(localStorage.getItem("kc-after-sign-in")).toBeNull();
  });
});
