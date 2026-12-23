import { describe, expect, it } from "vitest";
import { peekDepth, stepsToClose } from "../src/lib/peekHistory";

describe("the history steps of a row opened beside the page", () => {
  it("goes back over every row opened since the page", () => {
    const first = { peekDepth: peekDepth(false, null) };
    expect(stepsToClose(first)).toBe(1);
    expect(stepsToClose({ peekDepth: peekDepth(true, first) })).toBe(2);
  });

  it("doesn't go back when the row was reached by its address", () => {
    expect(stepsToClose(null)).toBe(0);
    expect(stepsToClose({ peekDepth: peekDepth(true, null) })).toBe(0);
  });
});
