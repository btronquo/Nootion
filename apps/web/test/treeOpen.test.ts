import { describe, expect, it } from "vitest";
import { ancestorsOf } from "../src/lib/treeOpen";

describe("the pages above one in the sidebar", () => {
  const pages = [
    { id: "a", parentId: null },
    { id: "b", parentId: "a" },
    { id: "c", parentId: "b" },
    { id: "shared", parentId: "not-listed" },
  ];

  it("lists them, nearest first", () => {
    expect(ancestorsOf(pages, "c")).toEqual(["b", "a"]);
    expect(ancestorsOf(pages, "a")).toEqual([]);
  });

  it("stops at the top of what is shared", () => {
    expect(ancestorsOf(pages, "shared")).toEqual([]);
  });

  it("knows nothing of a page of another tree", () => {
    expect(ancestorsOf(pages, "z")).toBeNull();
  });
});
