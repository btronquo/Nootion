import { Extension } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { t } from "@nootion/shared";
import { useClosing } from "../components/ui";
import { leaveEditor } from "../lib/focus";

export type ViewerImage = { src: string; alt: string };

/**
 * Opens a page's images in a full-screen viewer when they are clicked, in the editor and in the read-only views
 * (a locked page, a public page). Alt+click or Shift+click selects the image instead, as a click used to (to delete or
 * move it).
 *
 * The viewer opens on the click itself, not on the mouseup ProseMirror calls handleClick on: ProseMirror only calls it
 * after a mousedown it handled, which is not the case after a touch, nor always on a page that can't be edited (#109).
 * handleClick still claims the clicks that open the viewer, so that ProseMirror doesn't select the image as well.
 */
export const ImageViewer = Extension.create({
  name: "imageViewer",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("imageViewer"),
        props: {
          handleClick: (view, _pos, event) => !!clickedImage(view, event),
          handleDOMEvents: {
            click: (view, event) => {
              const target = clickedImage(view, event);
              if (!target) return false;
              event.preventDefault();
              // On a touch screen, where nothing shows on hover, a first tap picks the image of an editable page (for
              // its bar and handles), and a second one opens it.
              if (view.editable && touchScreen()) {
                const sel = view.state.selection;
                if (!(sel instanceof NodeSelection && view.nodeDOM(sel.from)?.contains(target))) {
                  const pos = view.posAtDOM(target, 0);
                  const $pos = pos >= 0 ? view.state.doc.resolve(pos) : null;
                  const at = $pos?.nodeAfter?.type.name === "image" ? pos : $pos?.nodeBefore?.type.name === "image" ? pos - 1 : -1;
                  if (at >= 0) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
                  return true;
                }
              }
              const imgs = pageImages(view.dom);
              openImageViewer(
                imgs.map((img) => ({ src: img.currentSrc || img.src, alt: img.alt })),
                Math.max(0, imgs.indexOf(target)),
              );
              return true;
            },
          },
        },
      }),
    ];
  },
});

/** A screen without hover: a finger, which picks an image before opening it. */
function touchScreen(): boolean {
  return !!window.matchMedia?.("(hover: none)").matches;
}

/** The image block a plain click landed on, if it should open the viewer. */
function clickedImage(view: EditorView, event: MouseEvent): HTMLImageElement | null {
  if (event.button !== 0 || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return null;
  const target = event.target;
  // Only the image blocks: blocks drawn by their own components (widgets, carousels...) handle their own clicks.
  return target instanceof HTMLImageElement && isImageBlock(target, view.dom as HTMLElement) ? target : null;
}

/** The image blocks of the page, in reading order. */
function pageImages(root: HTMLElement): HTMLImageElement[] {
  return [...root.querySelectorAll("img")].filter((img) => isImageBlock(img, root));
}

/**
 * An image block of this editor, not an image inside a block drawn by its own component (widgets, carousels…), nor
 * one of an editor nested in it (a synced block), nor a link.
 */
function isImageBlock(img: HTMLImageElement, root: HTMLElement): boolean {
  return !!img.src && img.hasAttribute("data-image-img") && img.closest(".ProseMirror") === root && !img.closest("a[href]");
}

let host: { root: Root; el: HTMLElement } | null = null;

/** Shows images in the full-screen viewer, starting at the given one. */
export function openImageViewer(images: ViewerImage[], index = 0) {
  if (!images.length) return;
  if (!host) {
    const el = document.createElement("div");
    document.body.appendChild(el);
    host = { root: createRoot(el), el };
  }
  const close = () => {
    host?.root.unmount();
    host?.el.remove();
    host = null;
  };
  // A new key restarts the viewer if one was already open.
  host.root.render(<Viewer key={Date.now()} images={images} start={Math.min(index, images.length - 1)} onClose={close} />);
}

function Viewer({ images, start, onClose }: { images: ViewerImage[]; start: number; onClose: () => void }) {
  const { closing, close } = useClosing(onClose);
  const [index, setIndex] = useState(start);
  // Full size: the image at its own size, to scroll around in (when it is bigger than the screen).
  const [full, setFull] = useState(false);
  const [bigger, setBigger] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const image = images[index]!;
  const many = images.length > 1;

  const go = useCallback(
    (d: number) => {
      setFull(false);
      setIndex((i) => (i + d + images.length) % images.length);
    },
    [images.length],
  );

  // Whether the fitted image is shrunk, so that showing it at full size shows more.
  const measure = useCallback(() => {
    const el = img.current;
    if (el?.naturalWidth) setBigger(el.naturalWidth > window.innerWidth * 0.92 || el.naturalHeight > window.innerHeight * 0.86);
  }, []);
  useEffect(() => {
    setBigger(false);
    if (img.current?.complete) measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [index, measure]);

  // The page behind loses the caret, and the phone its keyboard (#111).
  useEffect(() => leaveEditor(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft" && many) go(-1);
      else if (e.key === "ArrowRight" && many) go(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Capture: the editor and the page's own shortcuts must not get these keys while the viewer is open.
    window.addEventListener("keydown", onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
    };
  }, [close, go, many]);

  // Full size: starts on the middle of the image.
  useLayoutEffect(() => {
    const s = scroller.current;
    if (full && s) {
      s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2;
      s.scrollTop = (s.scrollHeight - s.clientHeight) / 2;
    }
  }, [full]);

  // On touch screens: two fingers zoom the image (not the page), one finger moves it once zoomed, a double tap zooms
  // in or back out. Not zoomed, a swipe left or right changes image (small screens have no arrows, which would cover
  // the image) and a swipe down closes the viewer.
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  // How far the image follows a finger swiping it down to close.
  const [pull, setPull] = useState(0);
  // Between gestures, the image glides to where it settles; during one, it follows the fingers.
  const [settling, setSettling] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ x: number; y: number; time: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    setZoom(NO_ZOOM);
    setPull(0);
  }, [index]);

  /** Where the image's centre is when it is neither moved nor zoomed. */
  const restingCentre = (z: Zoom) => {
    const r = img.current!.getBoundingClientRect();
    return { x: r.left + r.width / 2 - z.x, y: r.top + r.height / 2 - z.y };
  };
  /** The zoom, kept from drifting the image off the screen. */
  const bounded = (z: Zoom): Zoom => {
    const el = img.current;
    if (!el || z.scale <= 1.01) return NO_ZOOM;
    const maxX = Math.max(0, (el.offsetWidth * z.scale - window.innerWidth) / 2);
    const maxY = Math.max(0, (el.offsetHeight * z.scale - window.innerHeight) / 2);
    return { scale: z.scale, x: clamp(z.x, -maxX, maxX), y: clamp(z.y, -maxY, maxY) };
  };
  /** Zooms to this scale, keeping the point of the screen given under the finger. */
  const zoomAt = (from: Zoom, scale: number, at: { x: number; y: number }, to: { x: number; y: number } = at): Zoom => {
    const c = restingCentre(from);
    // The point of the image (from its centre, unzoomed) under the finger.
    const lx = (at.x - c.x - from.x) / from.scale;
    const ly = (at.y - c.y - from.y) / from.scale;
    return { scale, x: to.x - c.x - scale * lx, y: to.y - c.y - scale * ly };
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (full || !img.current) return (gesture.current = null);
    setSettling(false);
    const z = zoomRef.current;
    if (e.touches.length >= 2) {
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      gesture.current = { kind: "pinch", start: z, dist: distance(a, b), mid: middle(a, b) };
    } else if (e.touches.length === 1) {
      const p = e.touches[0]!;
      gesture.current = { kind: z.scale > 1 ? "pan" : "swipe", start: z, x: p.clientX, y: p.clientY, moved: false };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      if (e.touches.length < 2) return;
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      const scale = clamp((g.start.scale * distance(a, b)) / g.dist, 1, MAX_ZOOM);
      setZoom(zoomAt(g.start, scale, g.mid, middle(a, b)));
      return;
    }
    const p = e.touches[0];
    if (!p) return;
    const dx = p.clientX - g.x;
    const dy = p.clientY - g.y;
    if (Math.hypot(dx, dy) > 8) g.moved = true;
    if (g.kind === "pan") setZoom({ ...g.start, x: g.start.x + dx, y: g.start.y + dy });
    // Downwards more than sideways: the image follows the finger, to be let go of.
    else if (dy > 0 && dy > Math.abs(dx)) setPull(dy);
    else setPull(0);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g) return;
    const p = e.changedTouches[0];
    if (g.kind === "pinch") {
      // One finger still down: it carries on moving the image.
      const rest = e.touches[0];
      const z = zoomRef.current;
      gesture.current = rest && z.scale > 1 ? { kind: "pan", start: z, x: rest.clientX, y: rest.clientY, moved: true } : null;
      if (!rest) settle(bounded(z));
      return;
    }
    if (e.touches.length > 0) return;
    gesture.current = null;
    if (!p) return;
    const dx = p.clientX - g.x;
    const dy = p.clientY - g.y;
    if (!g.moved) {
      // A double tap zooms in on that spot, or back out.
      const now = Date.now();
      const prev = lastTap.current;
      if (prev && now - prev.time < 300 && Math.hypot(p.clientX - prev.x, p.clientY - prev.y) < 30) {
        lastTap.current = null;
        settle(g.start.scale > 1 ? NO_ZOOM : bounded(zoomAt(g.start, DOUBLE_TAP_ZOOM, { x: p.clientX, y: p.clientY })));
        e.preventDefault();
      } else lastTap.current = { x: p.clientX, y: p.clientY, time: now };
      return;
    }
    if (g.kind === "pan") return settle(bounded(zoomRef.current));
    if (dy > 100 && dy > Math.abs(dx)) return close();
    setSettling(true);
    setPull(0);
    if (many && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  };
  const settle = (z: Zoom) => {
    setSettling(true);
    setZoom(z);
  };
  const zoomed = zoom.scale > 1 || zoom.x !== 0 || zoom.y !== 0;

  const button = "flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white/85 transition hover:bg-black/70 hover:text-white";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.alt || t("imageViewer.close")}
      className="nt-backdrop fixed inset-0 z-[100] bg-black/95 select-none"
      data-closing={closing || undefined}
      // Two fingers zoom the image, not the page behind.
      style={{ touchAction: "none", ...(pull ? { backgroundColor: `rgb(0 0 0 / ${0.95 * Math.max(0.3, 1 - pull / 400)})` } : {}) }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div
        ref={scroller}
        className={`absolute inset-0 overflow-auto ${full ? "" : "flex items-center justify-center p-4 sm:p-12"}`}
        // A click beside the image closes the viewer.
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <img
          ref={img}
          key={image.src}
          src={image.src}
          alt={image.alt}
          draggable={false}
          onLoad={measure}
          // On touch screens, two fingers or a double tap zoom instead.
          onClick={() => bigger && !touchScreen() && setFull((f) => !f)}
          style={
            zoomed || pull
              ? {
                  transform: `translate(${zoom.x}px, ${zoom.y + pull}px) scale(${zoom.scale})`,
                  transition: settling ? "transform 200ms var(--nt-ease-out)" : undefined,
                }
              : settling
                ? { transition: "transform 200ms var(--nt-ease-out)" }
                : undefined
          }
          title={bigger ? t(full ? "imageViewer.zoomOut" : "imageViewer.zoomIn") : undefined}
          className={
            full
              ? "m-auto block max-w-none cursor-zoom-out"
              : // Moved by a finger, it fades out where it is when closed, instead of sinking from the middle.
                `${zoomed || pull ? "" : "nt-dialog"} max-h-full max-w-full rounded-sm object-contain shadow-2xl ${bigger ? "cursor-zoom-in" : ""}`
          }
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 p-3">
        {many && (
          <span className="rounded-full bg-black/40 px-3 py-1 text-sm text-white/85 tabular-nums">
            {index + 1} / {images.length}
          </span>
        )}
        {image.alt && <span className="min-w-0 truncate text-sm text-white/70">{image.alt}</span>}
        <div className="pointer-events-auto ml-auto flex gap-2">
          <a className={button} href={image.src} target="_blank" rel="noopener noreferrer" title={t("imageViewer.open")} aria-label={t("imageViewer.open")}>
            <ExternalLink size={18} />
          </a>
          <button type="button" className={button} onClick={close} title={t("imageViewer.close")} aria-label={t("imageViewer.close")}>
            <X size={20} />
          </button>
        </div>
      </div>

      {many && (
        <>
          <button
            type="button"
            className={`${button} absolute top-1/2 left-3 max-sm:hidden -translate-y-1/2`}
            onClick={() => go(-1)}
            title={t("imageViewer.previous")}
            aria-label={t("imageViewer.previous")}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className={`${button} absolute top-1/2 right-3 max-sm:hidden -translate-y-1/2`}
            onClick={() => go(1)}
            title={t("imageViewer.next")}
            aria-label={t("imageViewer.next")}
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}
    </div>
  );
}

type Zoom = { scale: number; x: number; y: number };
const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
const MAX_ZOOM = 6;
const DOUBLE_TAP_ZOOM = 2.5;

/** A touch gesture in the viewer, from where it started. */
type Gesture =
  { kind: "pinch"; start: Zoom; dist: number; mid: { x: number; y: number } } | { kind: "pan" | "swipe"; start: Zoom; x: number; y: number; moved: boolean };

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function distance(a: React.Touch, b: React.Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function middle(a: React.Touch, b: React.Touch): { x: number; y: number } {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}
