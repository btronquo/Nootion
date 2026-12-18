import { describe, expect, it } from "vitest";
import { attachmentIdOf, isServerPath } from "../src/lib/serverLinks";

const ORIGIN = "https://notes.example.com";
const at = (href: string) => new URL(href, `${ORIGIN}/page/abc`);
const ID = "0f8e5a2c-1b3d-4e5f-8a9b-0c1d2e3f4a5b";

describe("links to attachments", () => {
  it("are recognised as a path or a full URL of this server", () => {
    expect(attachmentIdOf(at(`/api/attachments/${ID}`), ORIGIN)).toBe(ID);
    expect(attachmentIdOf(at(`${ORIGIN}/api/attachments/${ID}?download`), ORIGIN)).toBe(ID);
    expect(attachmentIdOf(at(`/api/attachments/${ID.toUpperCase()}/`), ORIGIN)).toBe(ID);
  });

  it("are not pages, other servers' files nor other server paths", () => {
    expect(attachmentIdOf(at(`https://elsewhere.example.com/api/attachments/${ID}`), ORIGIN)).toBeNull();
    expect(attachmentIdOf(at(`/page/${ID}`), ORIGIN)).toBeNull();
    expect(attachmentIdOf(at(`/api/attachments/${ID}/pdf`), ORIGIN)).toBeNull();
    expect(attachmentIdOf(at(`/api/public/token/attachments/${ID}`), ORIGIN)).toBeNull();
  });

  it("keep the server's paths away from the page router", () => {
    expect(isServerPath(at(`/api/attachments/${ID}`), ORIGIN)).toBe(true);
    expect(isServerPath(at("/api/pages/x/export"), ORIGIN)).toBe(true);
    expect(isServerPath(at(`/page/${ID}`), ORIGIN)).toBe(false);
    expect(isServerPath(at("/apis"), ORIGIN)).toBe(false);
    expect(isServerPath(at("https://elsewhere.example.com/api/x"), ORIGIN)).toBe(false);
  });
});
