import { describe, expect, it } from "vitest";
import { withoutPeek } from "../src/lib/peekHistory";

describe("the address of the page behind a row opened on a phone", () => {
  it("drops the row and keeps the rest of the query", () => {
    expect(withoutPeek("?peek=abc")).toBe("");
    expect(withoutPeek("?view=v1&peek=abc")).toBe("?view=v1");
    expect(withoutPeek("?view=v1")).toBe("?view=v1");
    expect(withoutPeek("")).toBe("");
  });
});
