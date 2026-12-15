import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Chat, { type ChatMessage } from "./Chat";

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

  it("opens large, and Esc puts it back", () => {
    render(chat(HELLO));
    fireEvent.click(screen.getByRole("button", { name: "Maximise chat" }));
    const region = screen.getByRole("region", { name: "Chat" });
    expect(region.classList.contains("chat-max")).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(region.classList.contains("chat-max")).toBe(false);
  });
});
