import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Crosshair, Filter, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import { customIconId, t, type PageGraph } from "@nootion/shared";
import { api } from "../lib/api";
import { pageTitle } from "../lib/tree";
import { filterGraph } from "../lib/graphFilter";
import { useWorkspaces } from "../lib/queries";
import { workspaceName } from "../lib/labels";
import { Button, Select } from "../components/ui";

interface Node extends SimulationNodeDatum {
  id: string;
  title: string;
  icon: string | null;
  kind: string;
  degree: number;
}
type Link = SimulationLinkDatum<Node> & { kind: "child" | "link" };

const radius = (n: Node) => 5 + Math.sqrt(n.degree) * 2.5;

/** Colour of a database row's dot, apart from pages and databases. */
const ROW_COLOR = { light: "#d08a2e", dark: "#e3a857" };

const DEPTHS = [1, 2, 3] as const;

/** Every page as a dot, and the links between them, as in Obsidian. A click opens the page. */
export function GraphPage() {
  const [params, setParams] = useSearchParams();
  const space = params.get("space");
  const tag = params.get("tag");
  const focus = params.get("page");
  const depth = Math.min(3, Math.max(1, Number(params.get("depth")) || 1));
  const setParam = (name: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );
  const [rowsChecked, setRows] = useState(false);
  // Tags are those of rows: choosing one brings them.
  const rows = rowsChecked || !!tag;
  const graph = useQuery({
    queryKey: ["graph", rows],
    queryFn: () => api<PageGraph>(rows ? "/pages/graph?rows=1" : "/pages/graph"),
    // Ticking the box keeps the graph on screen until the one with rows is there.
    placeholderData: (previous) => previous,
  });
  const loaded = graph.data && !graph.isPlaceholderData ? graph.data : null;
  // The local graph of a row: rows are needed to find it.
  useEffect(() => {
    if (loaded && focus && !rows && !loaded.nodes.some((n) => n.id === focus)) setRows(true);
  }, [loaded, focus, rows]);
  const spaces = useWorkspaces().data ?? [];
  const [children, setChildren] = useState(true);
  const [orphans, setOrphans] = useState(true);
  // Dots that stay on screen keep their place when a filter changes.
  const placed = useRef(new Map<string, { x: number; y: number }>());
  const data = useMemo(() => {
    if (!graph.data) return null;
    const { nodes, links } = filterGraph(graph.data, { children, orphans, space, tag, focus, depth });
    const at = placed.current;
    const seeded: Node[] = nodes.map((n) => ({ ...n, ...at.get(n.id) }));
    return { nodes: seeded, links: links.map((l) => ({ ...l })) as Link[] };
  }, [graph.data, children, orphans, space, tag, focus, depth]);
  useEffect(() => {
    if (!data) return;
    // The simulation moves these nodes: their places are read when the next filter is applied.
    const nodes = data.nodes;
    return () => {
      placed.current = new Map(nodes.filter((n) => n.x !== undefined).map((n) => [n.id, { x: n.x!, y: n.y! }]));
    };
  }, [data]);

  const present = useMemo(() => new Set(graph.data?.nodes.map((n) => n.workspaceId)), [graph.data]);
  const spaceChoices = spaces.filter((w) => present.has(w.id));
  const focusNode = focus ? graph.data?.nodes.find((n) => n.id === focus) : undefined;
  const tagGroups = graph.data?.tags ?? [];
  const label = "flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300";

  return (
    <div className="flex h-[calc(100dvh-3.25rem)] flex-col md:h-dvh">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-6 pb-3 sm:px-8">
        <h1 className="mr-auto text-2xl font-bold">{t("graph.title")}</h1>
        <label className={label}>
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={children} onChange={(e) => setChildren(e.target.checked)} />
          {t("graph.children")}
        </label>
        <label className={label}>
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={orphans} onChange={(e) => setOrphans(e.target.checked)} />
          {t("graph.orphans")}
        </label>
        <label className={label}>
          <input
            type="checkbox"
            className="h-4 w-4 accent-blue-600"
            checked={rows}
            disabled={!!tag}
            onChange={(e) => setRows(e.target.checked)}
            data-graph-rows
          />
          {/* The colour of their dots, as a legend. */}
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-[#d08a2e] dark:bg-[#e3a857]" />
          {t("graph.rows")}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-2 sm:px-8" data-graph-filters>
        <Filter size={14} className="text-neutral-400" aria-hidden />
        {spaceChoices.length > 1 && (
          <Select value={space ?? ""} onChange={(e) => setParam("space", e.target.value || null)} aria-label={t("graph.space")} data-graph-space>
            <option value="">{t("graph.allSpaces")}</option>
            {spaceChoices.map((w) => (
              <option key={w.id} value={w.id}>
                {workspaceName(w)}
              </option>
            ))}
          </Select>
        )}
        {tagGroups.length > 0 && (
          <Select value={tag ?? ""} onChange={(e) => setParam("tag", e.target.value || null)} aria-label={t("graph.tag")} className="max-w-64" data-graph-tag>
            <option value="">{t("graph.allTags")}</option>
            {tagGroups.map((g) => (
              <optgroup key={g.propertyId} label={`${pageTitle(g.databaseTitle)} › ${g.propertyName}`}>
                {g.options.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        )}
        {focus ? (
          <span
            className="flex items-center gap-1.5 rounded-md bg-blue-50 py-0.5 pr-1 pl-2 text-sm text-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
            data-graph-local
          >
            <Crosshair size={14} aria-hidden />
            <span className="max-w-48 truncate">{t("graph.around", { title: focusNode ? pageTitle(focusNode.title) : "…" })}</span>
            <select
              value={depth}
              onChange={(e) => setParam("depth", e.target.value === "1" ? null : e.target.value)}
              aria-label={t("graph.depth")}
              title={t("graph.depth")}
              className="rounded bg-transparent px-1 text-sm"
            >
              {DEPTHS.map((d) => (
                <option key={d} value={d}>
                  {t("graph.depthLevel", { count: d })}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setParams((prev) => (prev.delete("page"), prev.delete("depth"), prev), { replace: true })}
              aria-label={t("graph.wholeGraph")}
              title={t("graph.wholeGraph")}
              className="rounded p-0.5 hover:bg-blue-100 dark:hover:bg-blue-900"
            >
              <X size={14} />
            </button>
          </span>
        ) : (
          <span className="text-xs text-neutral-500">{t("graph.localHint")}</span>
        )}
        {(space || tag) && (
          <Button variant="ghost" onClick={() => setParams((prev) => (prev.delete("space"), prev.delete("tag"), prev), { replace: true })}>
            {t("graph.clearFilters")}
          </Button>
        )}
      </div>
      <p className="px-5 pb-2 text-xs text-neutral-500 sm:px-8">{t("graph.help")}</p>
      <div className="relative min-h-0 flex-1">
        {!data ? (
          <p className="px-8 text-sm text-neutral-500">{t("common.loading")}</p>
        ) : data.nodes.length ? (
          <GraphCanvas nodes={data.nodes} links={data.links} focus={focus} onFocus={(id) => setParam("page", id)} />
        ) : (
          <p className="px-8 text-sm text-neutral-500" data-graph-empty>
            {t("graph.empty")}
          </p>
        )}
      </div>
    </div>
  );
}

function GraphCanvas({ nodes, links, focus, onFocus }: { nodes: Node[]; links: Link[]; focus: string | null; onFocus: (id: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  // Kept out of the effect's dependencies: a new function each render shouldn't restart the layout.
  const focusOn = useRef(onFocus);
  useEffect(() => {
    focusOn.current = onFocus;
  });

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const view = { x: 0, y: 0, k: 1 };
    let width = 0;
    let height = 0;
    let hover: Node | null = null;
    let dragging: Node | null = null;
    let panning: { x: number; y: number } | null = null;
    let moved = false;
    // Fingers (or the mouse) on the canvas, by pointer, so that two of them pinch-zoom.
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; wx: number; wy: number; k: number } | null = null;
    // Until the reader moves or zooms, the view keeps the whole graph in sight.
    let touched = false;
    function fit() {
      if (!nodes.length || !width) return;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const n of nodes) [x0, y0, x1, y1] = [Math.min(x0, n.x!), Math.min(y0, n.y!), Math.max(x1, n.x!), Math.max(y1, n.y!)];
      const k = Math.min(2.2, Math.max(0.2, Math.min((width - 120) / (x1 - x0 || 1), (height - 80) / (y1 - y0 || 1))));
      view.k = k;
      view.x = (-(x0 + x1) / 2) * k;
      view.y = (-(y0 + y1) / 2) * k;
    }
    const neighbours = new Map<string, Set<string>>();
    for (const l of links) {
      const s = l.source as string;
      const d = l.target as string;
      if (!neighbours.has(s)) neighbours.set(s, new Set());
      if (!neighbours.has(d)) neighbours.set(d, new Set());
      neighbours.get(s)!.add(d);
      neighbours.get(d)!.add(s);
    }
    // Uploaded icons are drawn as images once loaded.
    const images = new Map<string, HTMLImageElement>();
    for (const n of nodes) {
      const id = customIconId(n.icon);
      if (id && !images.has(n.id)) {
        const img = new Image();
        img.src = `/api/icons/${id}/image`;
        img.onload = () => draw();
        images.set(n.id, img);
      }
    }

    const sim = forceSimulation<Node>(nodes)
      .force(
        "link",
        forceLink<Node, Link>(links)
          .id((n) => n.id)
          .distance((l) => (l.kind === "child" ? 40 : 70))
          .strength(0.4),
      )
      .force("charge", forceManyBody().strength(-120))
      .force("center", forceCenter(0, 0))
      .force("x", forceX(0).strength(0.04))
      .force("y", forceY(0).strength(0.04))
      .force(
        "collide",
        forceCollide<Node>().radius((n) => radius(n) + 2),
      )
      .on("tick", () => {
        if (!touched && sim.alpha() < 0.3) fit();
        draw();
      });

    const dark = () => document.documentElement.classList.contains("dark");
    // Hovering fades the highlight in and out rather than switching it at once.
    const fade = new Map<object, { a: number; h: number; la: number }>();
    const state = (key: object, a: number, la = 0) => {
      let st = fade.get(key);
      if (!st) fade.set(key, (st = { a, h: 0, la }));
      return st;
    };
    let last = performance.now();
    let frame = 0;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    function draw() {
      const now = performance.now();
      // At most one frame's worth: the first frame after a pause starts the fade, not ends it.
      const step = reduced ? 1 : 1 - Math.exp(-Math.min(now - last, 34) / 120);
      last = now;
      let settled = true;
      const ease = (from: number, to: number) => {
        const next = from + (to - from) * step;
        if (Math.abs(to - next) > 0.005) {
          settled = false;
          return next;
        }
        return to;
      };

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2 + view.x, height / 2 + view.y);
      ctx.scale(view.k, view.k);
      const d = dark();
      const near = hover ? neighbours.get(hover.id) : null;
      const lit = (n: Node) => !hover || n === hover || !!near?.has(n.id);
      const DIM = 0.3;

      for (const l of links) {
        const s = l.source as Node;
        const e = l.target as Node;
        const on = !!hover && (s === hover || e === hover);
        const st = state(l, 1);
        st.a = ease(st.a, hover && !on ? DIM : 1);
        st.h = ease(st.h, on ? 1 : 0);
        ctx.lineWidth = (1 + 0.6 * st.h) / Math.sqrt(view.k);
        if (l.kind === "child") ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(s.x!, s.y!);
        ctx.lineTo(e.x!, e.y!);
        ctx.globalAlpha = st.a * (1 - st.h);
        ctx.strokeStyle = d ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.2)";
        ctx.stroke();
        if (st.h > 0) {
          ctx.globalAlpha = st.h;
          ctx.strokeStyle = "#2383e2";
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      for (const n of nodes) {
        const r = radius(n);
        const st = state(n, 1);
        st.a = ease(st.a, lit(n) ? 1 : DIM);
        st.h = ease(st.h, n === hover ? 1 : 0);
        ctx.beginPath();
        ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2);
        ctx.globalAlpha = st.a;
        ctx.fillStyle =
          n.kind === "database" ? (d ? "#7aa7d9" : "#5b8fc7") : n.kind === "row" ? (d ? ROW_COLOR.dark : ROW_COLOR.light) : d ? "#a3a3a3" : "#8a8a8a";
        ctx.fill();
        if (st.h > 0) {
          ctx.globalAlpha = st.a * st.h;
          ctx.fillStyle = "#2383e2";
          ctx.fill();
        }
        if (n.id === focus) {
          // The page the local graph is around.
          ctx.globalAlpha = st.a;
          ctx.lineWidth = 2 / Math.sqrt(view.k);
          ctx.strokeStyle = "#2383e2";
          ctx.beginPath();
          ctx.arc(n.x!, n.y!, r + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        const img = images.get(n.id);
        if (img?.complete && img.naturalWidth) {
          ctx.globalAlpha = st.a;
          ctx.drawImage(img, n.x! - r, n.y! - r, r * 2, r * 2);
        }
      }
      // Titles: of the big dots, of all in a small graph or once zoomed in, and of the hovered page's neighbours.
      ctx.font = `${12 / view.k}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const n of nodes) {
        const usual = nodes.length <= 80 || view.k > 1.4 || n.degree >= 6;
        const st = state(n, 1);
        st.la = ease(st.la, hover ? (lit(n) ? 1 : usual ? DIM : 0) : usual ? 1 : 0);
        if (st.la <= 0.01) continue;
        ctx.globalAlpha = st.la;
        ctx.fillStyle = d ? "#e5e5e5" : "#262626";
        const emoji = n.icon && !customIconId(n.icon) ? `${n.icon} ` : "";
        ctx.fillText(emoji + pageTitle(n.title), n.x!, n.y! + radius(n) + 3 / view.k);
      }
      ctx.globalAlpha = 1;
      if (!settled && !frame) frame = requestAnimationFrame(() => ((frame = 0), draw()));
    }

    function resize() {
      const rect = el.parentElement!.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = window.devicePixelRatio || 1;
      el.width = width * dpr;
      el.height = height * dpr;
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
      draw();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el.parentElement!);
    resize();

    const toWorld = (e: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect();
      return { x: (e.clientX - rect.left - width / 2 - view.x) / view.k, y: (e.clientY - rect.top - height / 2 - view.y) / view.k };
    };
    const nodeAt = (e: { clientX: number; clientY: number }) => {
      const p = toWorld(e);
      let best: Node | null = null;
      for (const n of nodes) {
        const r = radius(n) + 3 / view.k;
        if ((n.x! - p.x) ** 2 + (n.y! - p.y) ** 2 <= r * r) best = n;
      }
      return best;
    };

    // Lets go of the dot being dragged, if any.
    const release = () => {
      if (!dragging) return;
      dragging.fx = null;
      dragging.fy = null;
      sim.alphaTarget(0);
      dragging = null;
    };
    const local = (p: { x: number; y: number }) => {
      const rect = el.getBoundingClientRect();
      return { x: p.x - rect.left - width / 2, y: p.y - rect.top - height / 2 };
    };
    // Two fingers: the point of the graph between them stays between them, and their spread sets the zoom.
    const startPinch = () => {
      const [a, b] = [...pointers.values()];
      const m = local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, wx: (m.x - view.x) / view.k, wy: (m.y - view.y) / view.k, k: view.k };
    };

    const onDown = (e: PointerEvent) => {
      // The right button is for the local graph (see onContext).
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      touched = true;
      if (pointers.size >= 2) {
        // A second finger turns a drag or a pan into a pinch, and the touch is no longer a tap.
        release();
        panning = null;
        moved = true;
        if (pointers.size === 2) startPinch();
        return;
      }
      moved = false;
      const n = nodeAt(e);
      if (n) {
        dragging = n;
        n.fx = n.x;
        n.fy = n.y;
        sim.alphaTarget(0.3).restart();
      } else panning = { x: e.clientX - view.x, y: e.clientY - view.y };
    };
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const m = local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const k = Math.min(4, Math.max(0.2, (pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d));
        view.k = k;
        view.x = m.x - pinch.wx * k;
        view.y = m.y - pinch.wy * k;
        draw();
      } else if (dragging) {
        moved = true;
        const p = toWorld(e);
        dragging.fx = p.x;
        dragging.fy = p.y;
      } else if (panning) {
        moved = true;
        view.x = e.clientX - panning.x;
        view.y = e.clientY - panning.y;
        draw();
      } else {
        const n = nodeAt(e);
        if (n !== hover) {
          hover = n;
          el.style.cursor = n ? "pointer" : "grab";
          draw();
        }
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pinch) {
        if (pointers.size >= 2) startPinch();
        else {
          pinch = null;
          // The finger left on the canvas carries on panning from where it is.
          const rest = [...pointers.values()][0];
          if (rest) panning = { x: rest.x - view.x, y: rest.y - view.y };
        }
        return;
      }
      if (dragging && !moved && e.type === "pointerup") navigate(`/page/${dragging.id}`);
      release();
      panning = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched = true;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left - width / 2;
      const my = e.clientY - rect.top - height / 2;
      const k = Math.min(4, Math.max(0.2, view.k * Math.exp(-e.deltaY * 0.0015)));
      // Zooms around the mouse.
      view.x = mx - ((mx - view.x) * k) / view.k;
      view.y = my - ((my - view.y) * k) / view.k;
      view.k = k;
      draw();
    };
    const onLeave = () => {
      if (hover && !dragging) {
        hover = null;
        draw();
      }
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    // Some mobile browsers (Firefox on Android) still zoom the page under touch-action: none;
    // cancelling the touches on the canvas keeps the gestures for the graph.
    // A single finger's touchstart is left alone, so that a long press still opens the local graph.
    const onTouch = (e: TouchEvent) => {
      if (e.cancelable && (e.type === "touchmove" || e.touches.length > 1)) e.preventDefault();
    };
    el.addEventListener("touchstart", onTouch, { passive: false });
    el.addEventListener("touchmove", onTouch, { passive: false });
    // Safari's own pinch events.
    const onGesture = (e: Event) => e.preventDefault();
    el.addEventListener("gesturestart", onGesture);
    el.addEventListener("gesturechange", onGesture);
    // A right click (or a long press) shows the pages around the one clicked.
    const onContext = (e: MouseEvent) => {
      const n = nodeAt(e);
      if (!n) return;
      e.preventDefault();
      // A long press during a pinch is not a request for the local graph.
      if (pointers.size > 1 || pinch) return;
      release();
      focusOn.current(n.id);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("contextmenu", onContext);
    return () => {
      el.removeEventListener("contextmenu", onContext);
      cancelAnimationFrame(frame);
      sim.stop();
      observer.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("touchstart", onTouch);
      el.removeEventListener("touchmove", onTouch);
      el.removeEventListener("gesturestart", onGesture);
      el.removeEventListener("gesturechange", onGesture);
      el.removeEventListener("wheel", onWheel);
    };
  }, [nodes, links, navigate, focus]);

  return <canvas ref={canvas} className="absolute inset-0 cursor-grab touch-none" data-graph aria-label={t("graph.title")} />;
}
