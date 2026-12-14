import { describe, expect, it } from "vitest";
import { initials } from "./Avatar";

describe("initials", () => {
  it("takes the first and last names", () => {
    expect(initials("Night Pool")).toBe("NP");
    expect(initials("Ann Marie Example")).toBe("AE");
    expect(initials("knight")).toBe("K");
  });

  it("skips words without letters and works beyond English", () => {
    expect(initials("Nischal (demo)")).toBe("ND");
    expect(initials("Maya - 2")).toBe("M2");
    expect(initials("निश्चल खनाल")).toBe("नख");
    expect(initials("  ")).toBe("?");
  });
});
