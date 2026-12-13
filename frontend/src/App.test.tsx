import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("App", () => {
  it("shows the title and the menu actions", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "KhanalChess" })).toBeTruthy();
    for (const name of ["PLAY", "Continue with Google", "About Us"]) {
      expect(screen.getByRole("link", { name })).toBeTruthy();
    }
  });

  it("sends the Google button to the backend sign-in", () => {
    render(<App />);
    const link = screen.getByRole("link", { name: "Continue with Google" });
    expect(link.getAttribute("href")).toBe(
      "http://localhost:8000/auth/google/login",
    );
  });

  it("opens the game screen from PLAY and goes back from Menu", async () => {
    render(<App />);
    expect(screen.getByRole("link", { name: "PLAY" }).getAttribute("href")).toBe("#play");

    await act(async () => {
      window.location.hash = "#play";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("grid", { name: "Chess board" })).toBeTruthy();

    await act(async () => {
      window.location.hash = "";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("link", { name: "PLAY" })).toBeTruthy();
  });
});
