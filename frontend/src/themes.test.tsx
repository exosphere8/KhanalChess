import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Settings from "./Settings";
import { THEMES, followTheme, setSetting } from "./settings";

afterEach(() => {
  cleanup();
  setSetting("theme", "mc1");
  localStorage.clear();
});

describe("themes", () => {
  it("offers Midnight Croissant 1 to 5 and the two holiday themes", () => {
    expect(THEMES.map((t) => t.name)).toEqual([
      "Midnight Croissant 1",
      "Midnight Croissant 2",
      "Midnight Croissant 3",
      "Midnight Croissant 4",
      "Midnight Croissant 5",
      "Halloween",
      "Christmas",
    ]);
  });

  it("saves the chosen theme and puts it on the page", () => {
    const stop = followTheme();
    expect(document.documentElement.dataset.theme).toBe("mc1");
    render(<Settings me={{ id: 1, display_name: "Ann Example" }} onDeleted={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: /Halloween/ }));
    expect(document.documentElement.dataset.theme).toBe("halloween");
    expect(JSON.parse(localStorage.getItem("kc-settings") ?? "{}").theme).toBe("halloween");
    stop();
  });
});
