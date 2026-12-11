import type { PageGraph } from "@nootion/shared";

type GraphLink = PageGraph["links"][number];

/**
 * What is left of the graph once filtered: the pages of one space, the rows with a tag (and the pages linked to them),
 * and the pages around one page, up to `depth` links away. The chosen page always stays.
 */
export function filterGraph(
  graph: PageGraph,
  opts: { children: boolean; orphans: boolean; space?: string | null; tag?: string | null; focus?: string | null; depth?: number },
) {
  const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  // A row's line to its database stays without subpages: it is what places the row.
  const ofDatabase = (l: GraphLink) => kinds.get(l.target) === "row" && kinds.get(l.source) === "database";
  let links = graph.links.filter((l) => opts.children || l.kind === "link" || ofDatabase(l));
  let keep = new Set(graph.nodes.filter((n) => !opts.space || n.workspaceId === opts.space || n.id === opts.focus).map((n) => n.id));
  const within = () => (links = links.filter((l) => keep.has(l.source) && keep.has(l.target)));
  within();
  if (opts.tag) {
    const tagged = new Set(graph.nodes.filter((n) => keep.has(n.id) && n.tags?.includes(opts.tag!)).map((n) => n.id));
    const next = new Set(tagged);
    // The pages a tagged row links to or is linked from, as context; not its database, which would bring all its rows.
    for (const l of links) {
      if (l.kind !== "link") continue;
      if (tagged.has(l.source)) next.add(l.target);
      if (tagged.has(l.target)) next.add(l.source);
    }
    if (opts.focus && keep.has(opts.focus)) next.add(opts.focus);
    keep = next;
    within();
  }
  if (opts.focus && keep.has(opts.focus)) {
    const around = new Map<string, string[]>();
    for (const l of links) {
      around.set(l.source, [...(around.get(l.source) ?? []), l.target]);
      around.set(l.target, [...(around.get(l.target) ?? []), l.source]);
    }
    const reached = new Set([opts.focus]);
    let ring = [opts.focus];
    for (let d = 0; d < (opts.depth ?? 1) && ring.length; d++) {
      const next: string[] = [];
      for (const id of ring) for (const n of around.get(id) ?? []) if (!reached.has(n)) (reached.add(n), next.push(n));
      ring = next;
    }
    keep = reached;
    within();
  }
  const degree = new Map<string, number>();
  for (const l of links) for (const id of [l.source, l.target]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const nodes = graph.nodes
    .filter((n) => keep.has(n.id) && (opts.orphans || degree.has(n.id) || n.id === opts.focus))
    .map((n) => ({ ...n, degree: degree.get(n.id) ?? 0 }));
  return { nodes, links };
}
