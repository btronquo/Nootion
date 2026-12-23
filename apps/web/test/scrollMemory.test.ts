import { describe, expect, it } from "vitest";
import { arrivalScroll } from "../src/lib/scrollMemory";

describe("where a page is scrolled to on arriving", () => {
  it("is where it was left, going back or forward", () => {
    expect(arrivalScroll({ type: "POP", samePage: false, hash: "", saved: 2058 })).toBe(2058);
    expect(arrivalScroll({ type: "POP", samePage: false, hash: "", saved: 0 })).toBe(0);
  });

  it("is the top when nothing is known, not where the previous page was", () => {
    expect(arrivalScroll({ type: "POP", samePage: false, hash: "", saved: undefined })).toBe(0);
  });

  it("is the top when a link is followed", () => {
    expect(arrivalScroll({ type: "PUSH", samePage: false, hash: "", saved: undefined })).toBe(0);
    expect(arrivalScroll({ type: "REPLACE", samePage: false, hash: "", saved: undefined })).toBe(0);
  });

  it("doesn't move when only the query or the hash changes", () => {
    expect(arrivalScroll({ type: "PUSH", samePage: true, hash: "", saved: undefined })).toBeNull();
    expect(arrivalScroll({ type: "REPLACE", samePage: true, hash: "", saved: undefined })).toBeNull();
  });

  it("is left to the editor for a link to a block or a to-do", () => {
    expect(arrivalScroll({ type: "POP", samePage: false, hash: "#block-ab12", saved: 900 })).toBe(0);
    expect(arrivalScroll({ type: "POP", samePage: true, hash: "#task-3", saved: 900 })).toBeNull();
  });
});
