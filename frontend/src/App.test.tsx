import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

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
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("App when signed out", () => {
  it("asks you to sign in before playing", async () => {
    signedIn(null);
    render(<App />);
    const signIn = await screen.findByRole("link", { name: "Sign in to play" });
    expect(signIn.getAttribute("href")).toBe("http://localhost:8000/auth/google/login");
    expect(screen.queryByRole("link", { name: "PLAY" })).toBeNull();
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
  it("welcomes the player and offers both games", async () => {
    const fetchMock = signedIn({ id: 5, display_name: "Night Pool" });
    render(<App />);
    expect(await screen.findByText("Welcome, Night Pool")).toBeTruthy();
    expect(screen.getByRole("link", { name: "PLAY" }).getAttribute("href")).toBe("#play");
    expect(screen.getByRole("link", { name: "Play a friend on this device" })).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:8000/me");
  });

  it("opens the bot game from PLAY and goes back to the menu", async () => {
    signedIn({ id: 5, display_name: "Night Pool" });
    render(<App />);
    await screen.findByText("Welcome, Night Pool");
    await go("#play");
    expect(screen.getByRole("grid", { name: "Chess board" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Bot level" })).toBeTruthy();
    await go("");
    expect(screen.getByRole("link", { name: "PLAY" })).toBeTruthy();
  });

  it("signs out", async () => {
    const fetchMock = signedIn({ id: 5, display_name: "Night Pool" });
    render(<App />);
    await screen.findByText("Welcome, Night Pool");
    await act(async () => screen.getByRole("button", { name: "Sign out" }).click());
    expect(await screen.findByRole("link", { name: "Sign in to play" })).toBeTruthy();
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:8000/logout");
  });
});
