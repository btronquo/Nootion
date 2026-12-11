import { describe, expect, it } from "vitest";
import type { PageGraph } from "@nootion/shared";
import { filterGraph } from "../src/lib/graphFilter";

const node = (id: string, workspaceId = "perso", kind: "page" | "row" | "database" = "page", tags?: string[]) => ({
  id,
  title: id,
  icon: null,
  kind,
  workspaceId,
  ...(tags ? { tags } : {}),
});

// a → b → c → d in "perso", e alone in "equipe"; base with rows r1 (tagged, linked to a) and r2.
const graph: PageGraph = {
  nodes: [
    node("a"),
    node("b"),
    node("c"),
    node("d"),
    node("e", "equipe"),
    node("base", "perso", "database"),
    node("r1", "perso", "row", ["genre:roman"]),
    node("r2", "perso", "row", ["genre:essai"]),
  ],
  links: [
    { source: "a", target: "b", kind: "link" },
    { source: "b", target: "c", kind: "link" },
    { source: "c", target: "d", kind: "child" },
    { source: "base", target: "r1", kind: "child" },
    { source: "base", target: "r2", kind: "child" },
    { source: "r1", target: "a", kind: "link" },
  ],
  tags: [],
};
const ids = (r: { nodes: { id: string }[] }) => r.nodes.map((n) => n.id).sort();
const all = { children: true, orphans: true };

describe("filtering the graph", () => {
  it("keeps one space", () => {
    expect(ids(filterGraph(graph, { ...all, space: "equipe" }))).toEqual(["e"]);
    expect(ids(filterGraph(graph, { ...all, space: "perso" }))).not.toContain("e");
  });

  it("keeps the rows with a tag and the pages they link with, not their database", () => {
    const r = filterGraph(graph, { ...all, tag: "genre:roman" });
    expect(ids(r)).toEqual(["a", "r1"]);
    expect(r.links).toEqual([{ source: "r1", target: "a", kind: "link" }]);
  });

  it("shows the pages around one, as deep as asked", () => {
    expect(ids(filterGraph(graph, { ...all, focus: "b", depth: 1 }))).toEqual(["a", "b", "c"]);
    expect(ids(filterGraph(graph, { ...all, focus: "b", depth: 2 }))).toEqual(["a", "b", "c", "d", "r1"]);
    // Without subpages, the dotted line to d doesn't count.
    expect(ids(filterGraph(graph, { children: false, orphans: true, focus: "c", depth: 3 }))).toEqual(["a", "b", "c", "r1"]);
  });

  it("keeps the chosen page even without links", () => {
    expect(ids(filterGraph(graph, { children: true, orphans: false, focus: "e" }))).toEqual(["e"]);
  });
});
