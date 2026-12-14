import { describe, expect, it } from "vitest";
import { opensAddressOnDrop } from "../src/lib/dragGuard";

describe("opensAddressOnDrop", () => {
  it("stops the drags of the app's own rows", () => {
    expect(opensAddressOnDrop(["application/x-nootion-page", "text/uri-list"], true)).toBe(true);
    expect(opensAddressOnDrop(["application/x-nootion-favorite"], false)).toBe(true);
  });

  it("stops a link of the app dragged by the browser itself", () => {
    expect(opensAddressOnDrop(["text/x-moz-url", "text/plain"], true)).toBe(true);
    expect(opensAddressOnDrop(["text/uri-list"], true)).toBe(true);
  });

  it("leaves other drags alone", () => {
    // Dragged text, files, and links from another window.
    expect(opensAddressOnDrop(["text/plain", "text/html"], true)).toBe(false);
    expect(opensAddressOnDrop(["Files"], false)).toBe(false);
    expect(opensAddressOnDrop(["text/uri-list"], false)).toBe(false);
  });
});
