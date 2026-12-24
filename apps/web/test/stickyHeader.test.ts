import { afterEach, describe, expect, it, vi } from "vitest";
import { belowPageHeader } from "../src/lib/stickyHeader";

const withMain = (height: string | null) =>
  vi.stubGlobal("document", {
    querySelector: () => (height === null ? null : { style: { getPropertyValue: () => height } }),
  });

describe("editor margins below the page header", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the caret below the header that stays at the top", () => {
    withMain("52px");
    const margin = belowPageHeader(5);
    expect(margin.top).toBe(57);
    expect([margin.right, margin.bottom, margin.left]).toEqual([5, 5, 5]);
  });

  it("follows the header's height when it changes", () => {
    let height = "52px";
    vi.stubGlobal("document", { querySelector: () => ({ style: { getPropertyValue: () => height } }) });
    const margin = belowPageHeader(0);
    expect(margin.top).toBe(52);
    height = "88px";
    expect(margin.top).toBe(88);
  });

  it("keeps the usual margin where there is no header", () => {
    withMain("");
    expect(belowPageHeader(5).top).toBe(5);
    withMain(null);
    expect(belowPageHeader(0).top).toBe(0);
  });
});
