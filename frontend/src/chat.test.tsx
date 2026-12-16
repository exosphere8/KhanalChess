import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Chat, { type ChatMessage } from "./Chat";
import { MIN_HEIGHT, MIN_WIDTH, defaultRect, keepOnScreen, pull } from "./chatWindow";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const HELLO: ChatMessage[] = [{ id: 1, from: "bot", text: "Hello" }];

function chat(messages: ChatMessage[]) {
  return <Chat messages={messages} playerName="Ann Example" onSend={() => {}} />;
}

describe("chat window", () => {
  it("folds to its title bar, counts new messages, and comes back", () => {
    const view = render(chat(HELLO));
    fireEvent.click(screen.getByRole("button", { name: "Minimise chat" }));
    expect(screen.queryByLabelText("Chat message")).toBeNull();
    expect(localStorage.getItem("kc-chat-size")).toBe("min");

    view.rerender(chat([...HELLO, { id: 2, from: "you", text: "Hi" }, { id: 3, from: "bot", text: "Ready?" }]));
    expect(screen.getByText("1 new")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Restore chat" }));
    expect(screen.getByLabelText("Chat message")).toBeTruthy();
    expect(screen.queryByText("1 new")).toBeNull();
    expect(localStorage.getItem("kc-chat-size")).toBe("normal");
  });

  it("stays folded in the next game", () => {
    localStorage.setItem("kc-chat-size", "min");
    render(chat(HELLO));
    expect(screen.queryByLabelText("Chat message")).toBeNull();
  });

  it("opens as a small window in the bottom right corner, and Esc puts it back", () => {
    render(chat(HELLO));
    fireEvent.click(screen.getByRole("button", { name: "Maximise chat" }));
    const region = screen.getByRole("region", { name: "Chat" });
    expect(region.classList.contains("chat-max")).toBe(true);
    // jsdom's window is 1024 by 768.
    expect(region.style.width).toBe("336px");
    expect(region.style.left).toBe(`${1024 - 336 - 16}px`);
    expect(region.style.top).toBe(`${768 - 448 - 16}px`);
    expect(region.querySelectorAll(".window-edge")).toHaveLength(8);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(region.classList.contains("chat-max")).toBe(false);
  });
});

describe("chat window edges", () => {
  const view = { width: 1366, height: 657 };
  const start = defaultRect(view);

  it("starts small, clear of the board, in the bottom right corner", () => {
    expect(start).toEqual({ left: 1366 - 336 - 16, top: 657 - 448 - 16, width: 336, height: 448 });
  });

  it("stretches from the right and bottom, and keeps the other edges still", () => {
    expect(pull(start, "se", -40, -30, view)).toEqual({ ...start, width: 296, height: 418 });
  });

  it("stretches from the left and top, keeping the right and bottom edges still", () => {
    const wider = pull(start, "nw", -100, -50, view);
    expect(wider.left + wider.width).toBe(start.left + start.width);
    expect(wider.top + wider.height).toBe(start.top + start.height);
    expect(wider.width).toBe(436);
    expect(wider.height).toBe(498);
  });

  it("does not shrink past its smallest size or stretch off the screen", () => {
    const tiny = pull(start, "w", 1000, 0, view);
    expect(tiny.width).toBe(MIN_WIDTH);
    expect(tiny.left + tiny.width).toBe(start.left + start.width);
    expect(pull(start, "n", 0, 1000, view).height).toBe(MIN_HEIGHT);
    expect(pull(start, "e", 1000, 0, view).width).toBe(view.width - start.left);
  });

  it("moves by its title bar but stays on the screen", () => {
    expect(pull(start, "move", -200, -100, view)).toEqual({ ...start, left: start.left - 200, top: start.top - 100 });
    expect(pull(start, "move", 5000, 5000, view)).toEqual({ ...start, left: 1366 - 336, top: 657 - 448 });
  });

  it("comes back on screen when the browser window gets smaller", () => {
    expect(keepOnScreen({ left: 1200, top: 500, width: 336, height: 448 }, { width: 1000, height: 600 })).toEqual({
      left: 664,
      top: 152,
      width: 336,
      height: 448,
    });
  });
});
