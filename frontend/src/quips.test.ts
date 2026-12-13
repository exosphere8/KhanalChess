import { describe, expect, it } from "vitest";
import { botLine, botReply, eventFor } from "./quips";

describe("KhanalBot's chat", () => {
  it("reacts to checks before captures", () => {
    expect(eventFor("Bxf7+", false)).toBe("you-check");
    expect(eventFor("Qxd8", true)).toBe("bot-captures");
    expect(eventFor("Nf3", false)).toBeNull();
  });

  it("answers what you say", () => {
    const first = () => 0;
    expect(botReply("good luck!", first)).toMatch(/alpha-beta/);
    expect(botReply("GG", first)).toBe("GG! Thanks for playing.");
    expect(botReply("what is 2 + 2", first)).toMatch(/next move/);
  });

  it("always has something to say", () => {
    expect(botLine("start", () => 0.99)).toBeTruthy();
  });
});
