import { describe, expect, it } from "vitest";
import { parseScrollbars, SCROLLBARS_CHOICES } from "../src/lib/scrollbars";

describe("scrollbars choice", () => {
  it("reads the saved choice", () => {
    expect(parseScrollbars("always")).toBe("always");
    expect(parseScrollbars("hidden")).toBe("hidden");
  });

  it("shows them on hover when nothing, or something unknown, is saved", () => {
    expect(parseScrollbars(null)).toBe("auto");
    expect(parseScrollbars(undefined)).toBe("auto");
    expect(parseScrollbars("")).toBe("auto");
    expect(parseScrollbars("thin")).toBe("auto");
  });

  it("offers the default first", () => {
    expect(SCROLLBARS_CHOICES[0]).toBe("auto");
  });
});
