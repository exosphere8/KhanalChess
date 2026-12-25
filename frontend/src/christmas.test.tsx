import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Christmas from "./Christmas";
import Holiday from "./Holiday";
import { resetSettings, setSetting } from "./settings";
import { play } from "./sound";

vi.mock("./sound", () => ({ play: vi.fn() }));

const SANTA = "Santa Claus in his sleigh";
// jsdom has no AnimationEvent, so React listens for the older event name.
const animationEnds = (element: Element) => fireEvent(element, new Event("webkitAnimationEnd", { bubbles: true }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  // jsdom has no canvas.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.mocked(play).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetSettings();
  localStorage.clear();
  window.location.hash = "";
});

describe("Holiday", () => {
  it("shows the extras only with the Christmas theme", async () => {
    const { container } = render(<Holiday />);
    for (const theme of ["mc1", "halloween"] as const) {
      act(() => setSetting("theme", theme));
      expect(container.innerHTML).toBe("");
    }
    act(() => setSetting("theme", "christmas"));
    await vi.waitFor(() => expect(container.querySelector(".xmas-snow")).toBeTruthy());
    act(() => setSetting("theme", "mc1"));
    expect(container.innerHTML).toBe("");
  });

  it("keeps the snow behind the page on screens with a board", async () => {
    setSetting("theme", "christmas");
    window.location.hash = "#online/3";
    const { container } = render(<Holiday />);
    await vi.waitFor(() => expect(container.querySelector(".xmas-snow.behind")).toBeTruthy());
    act(() => {
      window.location.hash = "#player/12";
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(container.querySelector(".xmas-snow.behind")).toBeNull();
  });
});

describe("Christmas", () => {
  it("sends Santa, who laughs and dashes off when touched, and comes back", () => {
    vi.useFakeTimers();
    render(<Christmas board={false} />);
    expect(screen.queryByRole("button", { name: SANTA })).toBeNull();
    wait(3_000);
    const santa = screen.getByRole("button", { name: SANTA });
    expect(play).toHaveBeenLastCalledWith("jingle");

    fireEvent.click(santa);
    fireEvent.click(santa);
    expect(vi.mocked(play).mock.calls.filter(([sound]) => sound === "hohoho")).toHaveLength(1);
    expect(santa.classList.contains("dash")).toBe(true);
    const words = screen.getByText("Ho ho ho!");

    animationEnds(santa);
    expect(screen.queryByRole("button", { name: SANTA })).toBeNull();
    animationEnds(words);
    expect(screen.queryByText("Ho ho ho!")).toBeNull();

    wait(31_000);
    expect(screen.getByRole("button", { name: SANTA }).classList.contains("dash")).toBe(false);
  });

  it("sends elves instead of Santa during a game", () => {
    vi.useFakeTimers();
    const { container } = render(<Christmas board />);
    wait(21_000);
    const elves = container.querySelector(".xmas-elves")!;
    expect(elves.querySelectorAll(".xmas-elf")).toHaveLength(3);
    expect(play).toHaveBeenLastCalledWith("elves");
    expect(screen.queryByRole("button")).toBeNull();
    animationEnds(elves);
    expect(container.querySelector(".xmas-elves")).toBeNull();
  });

  it("keeps still for people who ask for less motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<Christmas board={false} />);
    wait(60_000);
    expect(container.querySelector(".xmas-lights")).toBeTruthy();
    expect(container.querySelector(".xmas-snow")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
