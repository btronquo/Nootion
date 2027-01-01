import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Loader2, Search } from "lucide-react";
import {
  COPIED_COVER_SOURCES,
  COVER_GRADIENTS,
  COVER_SOURCE_NAMES,
  t,
  type CoverCredit,
  type CoverPhoto,
  type CoverPick,
  type CoverSearchResult,
  type CoverSource,
  type MessageKey,
} from "@nootion/shared";
import { Popover } from "../database/Popover";
import { pickFiles, uploadFile } from "../editor/upload";
import { api, useOnline } from "../lib/api";

const GRADIENTS: Record<(typeof COVER_GRADIENTS)[number], string> = {
  sunset: "linear-gradient(135deg, #f6d365, #fda085)",
  ocean: "linear-gradient(135deg, #89f7fe, #66a6ff)",
  forest: "linear-gradient(135deg, #c1e59f, #56ab2f)",
  dusk: "linear-gradient(135deg, #a18cd1, #fbc2eb)",
  peach: "linear-gradient(135deg, #ffecd2, #fcb69f)",
  slate: "linear-gradient(135deg, #8e9eab, #3f4c6b)",
};

const gradientOf = (cover: string) => (cover.startsWith("gradient:") ? (GRADIENTS[cover.slice(9) as keyof typeof GRADIENTS] ?? null) : null);

export interface CoverPatch {
  cover?: string | null;
  coverPosition?: number;
  coverCredit?: CoverCredit | null;
}

/** Home pages of the photo libraries, for the credit and the picker's footer. */
const SOURCE_SITES: Record<CoverSource, string> = {
  openverse: "https://openverse.org",
  unsplash: "https://unsplash.com/?utm_source=nootion&utm_medium=referral",
  pexels: "https://www.pexels.com",
};

/** "Photo: Jane Doe · CC BY 2.0 · Openverse", at the bottom of a cover found in a photo library. */
export function CoverCreditLine({ credit, className = "" }: { credit: CoverCredit; className?: string }) {
  const link = "underline decoration-white/40 underline-offset-2 hover:decoration-white";
  const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
  return (
    <div data-cover-credit className={`min-w-0 max-w-[calc(100%-1rem)] truncate rounded bg-black/45 px-1.5 py-0.5 text-[11px] leading-4 text-white/90 ${className}`}>
      {t("cover.photoBy")}{" "}
      {credit.authorUrl ? (
        <a href={credit.authorUrl} {...ext} className={link}>
          {credit.author}
        </a>
      ) : (
        credit.author
      )}
      {credit.license && (
        <>
          {" · "}
          {credit.licenseUrl ? (
            <a href={credit.licenseUrl} {...ext} className={link}>
              {credit.license}
            </a>
          ) : (
            credit.license
          )}
        </>
      )}
      {" · "}
      <a href={credit.url} {...ext} className={link}>
        {COVER_SOURCE_NAMES[credit.source]}
      </a>
    </div>
  );
}

const BANNER = "relative h-36 w-full overflow-hidden bg-neutral-100 sm:h-52 dark:bg-neutral-800";

/**
 * Banner at the top of a page. Editors change it, and drag an image up or down to choose the part shown. A row's
 * cover that comes from its database's cover column (`fromProperty`, the column's name) is changed in that column.
 */
export function PageCover({
  pageId,
  cover,
  position,
  credit,
  fromProperty = null,
  editable,
  onChange,
}: {
  pageId: string;
  cover: string;
  position: number;
  credit?: CoverCredit | null;
  fromProperty?: string | null;
  editable: boolean;
  onChange: (patch: CoverPatch) => void;
}) {
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  // Position while repositioning, saved or dropped at the end.
  const [moving, setMoving] = useState<number | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ y: number; from: number; range: number } | null>(null);
  const gradient = gradientOf(cover);
  const shown = moving ?? position;

  function onPointerDown(e: React.PointerEvent) {
    const el = img.current;
    if (moving === null || !el?.naturalWidth) return;
    // How far the image overflows its banner, once scaled to cover it.
    const box = el.getBoundingClientRect();
    const scale = Math.max(box.width / el.naturalWidth, box.height / el.naturalHeight);
    const range = el.naturalHeight * scale - box.height;
    if (range <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, from: moving, range };
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    setMoving(Math.round(Math.min(100, Math.max(0, d.from - ((e.clientY - d.y) / d.range) * 100))));
  }

  const btn = "rounded bg-white/90 px-2 py-1 text-xs text-neutral-700 shadow-sm hover:bg-white dark:bg-neutral-900/90 dark:text-neutral-200 dark:hover:bg-neutral-900";
  return (
    <div className={`group ${BANNER}`} data-cover>
      {gradient ? (
        <div className="h-full w-full" style={{ background: gradient }} />
      ) : (
        <img
          ref={img}
          src={cover}
          alt=""
          draggable={false}
          className={`h-full w-full select-none object-cover ${moving !== null ? "cursor-ns-resize touch-none" : ""}`}
          style={{ objectPosition: `center ${shown}%` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
        />
      )}
      {editable && moving !== null && (
        <>
          <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm font-medium text-white drop-shadow">
            {t("cover.dragHint")}
          </span>
          <div className="absolute bottom-2 right-2 flex gap-1">
            <button
              className={btn}
              onClick={() => {
                onChange({ coverPosition: moving });
                setMoving(null);
              }}
            >
              {t("cover.savePosition")}
            </button>
            <button className={btn} onClick={() => setMoving(null)}>
              {t("common.cancel")}
            </button>
          </div>
        </>
      )}
      {moving === null && (editable || credit) && (
        // The credit sits in the bottom right corner, barely visible until the cover is hovered; the buttons appear left of it.
        <div className="absolute bottom-2 right-2 flex max-w-[calc(100%-1rem)] items-center justify-end gap-1">
          {editable && (
            <div className="flex shrink-0 gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100">
              {fromProperty !== null ? (
                <span className={`${btn} cursor-default`} title={t("cover.fromPropertyHint", { name: fromProperty })} data-cover-from-property>
                  {t("cover.fromProperty", { name: fromProperty })}
                </span>
              ) : (
                <button className={btn} onClick={(e) => setPicker(e.currentTarget)}>
                  {t("cover.change")}
                </button>
              )}
              {!gradient && (
                <button className={btn} onClick={() => setMoving(position)}>
                  {t("cover.reposition")}
                </button>
              )}
            </div>
          )}
          {credit && <CoverCreditLine credit={credit} className="opacity-40 transition hover:opacity-100 group-hover:opacity-90" />}
        </div>
      )}
      {picker && <CoverPicker anchor={picker} pageId={pageId} hasCover onClose={() => setPicker(null)} onChange={onChange} />}
    </div>
  );
}

/** "Add a cover" button, shown next to "Add an icon" on pages without one. */
export function AddCoverButton({ pageId, onChange }: { pageId: string; onChange: (patch: CoverPatch) => void }) {
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        data-print-hide
        onClick={(e) => setPicker(e.currentTarget)}
        className="mb-2 flex items-center gap-1 rounded px-2 py-1 text-sm text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <ImagePlus size={16} /> {t("cover.add")}
      </button>
      {picker && <CoverPicker anchor={picker} pageId={pageId} hasCover={false} onClose={() => setPicker(null)} onChange={onChange} />}
    </>
  );
}

type Tab = "gallery" | CoverSource;

function CoverPicker({
  anchor,
  pageId,
  hasCover,
  onClose,
  onChange,
}: {
  anchor: HTMLElement;
  pageId: string;
  hasCover: boolean;
  onClose: () => void;
  onChange: (patch: CoverPatch) => void;
}) {
  const [tab, setTab] = useState<Tab>("gallery");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"upload" | "link" | null>(null);
  const online = useOnline();
  // Libraries administrators turned on; none offline.
  const sources = useQuery({
    queryKey: ["covers", "sources"],
    queryFn: async () => (await api<{ sources: CoverSource[] }>("/covers/sources")).sources,
    staleTime: 5 * 60_000,
    enabled: online,
  });
  const libraries = online ? (sources.data ?? []) : [];
  const pick = (cover: string | null, credit: CoverCredit | null = null) => {
    onChange({ cover, coverPosition: 50, coverCredit: credit });
    onClose();
  };

  async function upload() {
    const [file] = await pickFiles("image/*");
    if (!file) return;
    setBusy("upload");
    try {
      pick((await uploadFile(pageId, file)).url);
    } catch (err) {
      alert(t("editor.uploadFailed", { name: file.name, error: err instanceof Error ? err.message : String(err) }));
      setBusy(null);
    }
  }

  // A pasted link is copied into the page's files, so that it shows offline; kept as a link when it can't be.
  async function addLink(url: string) {
    if (!online) return pick(url);
    setBusy("link");
    try {
      pick((await api<CoverPick>(`/pages/${pageId}/cover/import`, { method: "POST", body: { url } })).cover);
    } catch {
      pick(url);
    }
  }

  const item = "w-full rounded px-2 py-1.5 text-left hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800";
  const tabClass = (on: boolean) =>
    `shrink-0 rounded px-2 py-1 text-xs font-medium ${on ? "bg-neutral-200/70 text-neutral-900 dark:bg-neutral-700 dark:text-white" : "text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"}`;
  return (
    <Popover anchor={anchor} onClose={onClose} width={libraries.length ? 380 : 280}>
      {libraries.length > 0 && (
        <div role="tablist" className="mb-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 pb-1 dark:border-neutral-800" data-cover-tabs>
          <button role="tab" aria-selected={tab === "gallery"} className={tabClass(tab === "gallery")} onClick={() => setTab("gallery")}>
            {t("cover.gallery")}
          </button>
          {libraries.map((source) => (
            <button key={source} role="tab" aria-selected={tab === source} className={tabClass(tab === source)} onClick={() => setTab(source)}>
              {COVER_SOURCE_NAMES[source]}
            </button>
          ))}
        </div>
      )}
      {tab === "gallery" ? (
        <>
          <div className="px-2 pb-1 pt-1 text-xs font-medium text-neutral-500">{t("cover.gradients")}</div>
          <div className="grid grid-cols-3 gap-1.5 px-2 pb-2">
            {COVER_GRADIENTS.map((name) => (
              <button
                key={name}
                onClick={() => pick(`gradient:${name}`)}
                aria-label={t(`cover.gradient.${name}` as MessageKey)}
                className="h-10 rounded ring-blue-500 hover:ring-2"
                style={{ background: GRADIENTS[name] }}
              />
            ))}
          </div>
          <button className={item} onClick={upload} disabled={!!busy}>
            {busy === "upload" ? t("common.uploading") : t("cover.upload")}
          </button>
          <form
            className="flex gap-1 px-2 py-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^https?:\/\/\S+$/.test(link.trim())) void addLink(link.trim());
            }}
          >
            <input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={t("cover.linkPlaceholder")}
              aria-label={t("cover.link")}
              className="min-w-0 flex-1 rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-700"
            />
            <button type="submit" disabled={!!busy} className="rounded bg-blue-600 px-2 py-1 text-sm text-white hover:bg-blue-700 disabled:opacity-60">
              {busy === "link" ? <Loader2 size={14} className="animate-spin" /> : t("common.add")}
            </button>
          </form>
          {hasCover && (
            <button className={`${item} text-red-600`} onClick={() => pick(null)}>
              {t("cover.remove")}
            </button>
          )}
        </>
      ) : (
        <PhotoSearch key={tab} source={tab} pageId={pageId} onPick={pick} />
      )}
    </Popover>
  );
}

/** Searching one photo library; a click sets the photo as the cover (copied into Nootion first, see COPIED_COVER_SOURCES). */
function PhotoSearch({ source, pageId, onPick }: { source: CoverSource; pageId: string; onPick: (cover: string, credit: CoverCredit | null) => void }) {
  const [query, setQuery] = useState("");
  const [photos, setPhotos] = useState<CoverPhoto[]>([]);
  const [searched, setSearched] = useState<{ q: string; page: number; more: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const copied = COPIED_COVER_SOURCES.includes(source);

  async function run(q: string, page: number) {
    setLoading(true);
    setError(null);
    try {
      const res = await api<CoverSearchResult>(`/covers/search?source=${source}&q=${encodeURIComponent(q)}&page=${page}`);
      setPhotos((list) => (page === 1 ? res.photos : [...list, ...res.photos.filter((p) => !list.some((x) => x.id === p.id))]));
      setSearched({ q, page, more: res.more });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function choose(photo: CoverPhoto) {
    setPicking(photo.id);
    setError(null);
    try {
      const res = await api<CoverPick>(`/pages/${pageId}/cover/photo`, { method: "POST", body: { source, id: photo.id } });
      onPick(res.cover, res.credit);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPicking(null);
    }
  }

  return (
    <div className="px-1 pb-1" data-cover-search={source}>
      <form
        className="flex items-center gap-1.5 rounded border border-neutral-300 px-2 py-1 focus-within:border-blue-500 dark:border-neutral-700"
        onSubmit={(e) => {
          e.preventDefault();
          const q = query.trim();
          if (q) void run(q, 1);
        }}
      >
        <Search size={14} className="shrink-0 text-neutral-400" />
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("cover.searchPlaceholder", { source: COVER_SOURCE_NAMES[source] })}
          aria-label={t("cover.searchPlaceholder", { source: COVER_SOURCE_NAMES[source] })}
          className="min-w-0 flex-1 bg-transparent py-0.5 text-sm outline-none"
        />
        {loading && <Loader2 size={14} className="shrink-0 animate-spin text-neutral-400" />}
      </form>
      {error && <p className="px-1 pt-2 text-xs text-red-600">{error}</p>}
      {searched && !photos.length && !loading && !error && <p className="px-1 py-4 text-center text-xs text-neutral-500">{t("cover.noResults")}</p>}
      {photos.length > 0 && (
        <div className="mt-2 grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto">
          {photos.map((p) => (
            <button
              key={p.id}
              onClick={() => void choose(p)}
              disabled={!!picking}
              title={[p.alt, `${t("cover.photoBy")} ${p.credit.author}`].filter(Boolean).join(" — ")}
              className="group/photo relative h-[4.5rem] overflow-hidden rounded bg-neutral-100 ring-blue-500 hover:ring-2 disabled:cursor-wait dark:bg-neutral-800"
            >
              <img src={p.thumb} alt={p.alt} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1 pb-0.5 pt-3 text-left text-[10px] text-white opacity-0 transition group-hover/photo:opacity-100 touch:opacity-100">
                {p.credit.author}
              </span>
              {picking === p.id && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
                  <Loader2 size={18} className="animate-spin" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {searched?.more && photos.length > 0 && (
        <button className="mt-1.5 w-full rounded px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800" disabled={loading} onClick={() => void run(searched.q, searched.page + 1)}>
          {t("cover.more")}
        </button>
      )}
      <p className="mt-2 px-1 text-[11px] leading-4 text-neutral-500">
        {t(copied ? "cover.copiedNote" : "cover.linkedNote", { source: COVER_SOURCE_NAMES[source] })}{" "}
        <a href={SOURCE_SITES[source]} target="_blank" rel="noopener noreferrer" className="underline">
          {COVER_SOURCE_NAMES[source]}
        </a>
      </p>
    </div>
  );
}

/** Read-only banner, for public pages. */
export function CoverBanner({ cover, position, credit }: { cover: string; position: number; credit?: CoverCredit | null }) {
  return (
    <div className={`group ${BANNER}`}>
      <CoverFill cover={cover} position={position} />
      {credit && <CoverCreditLine credit={credit} className="absolute bottom-2 right-2 opacity-40 transition hover:opacity-100 group-hover:opacity-90" />}
    </div>
  );
}

/** A cover filling its box: a gradient, or an image cropped at the chosen position. */
export function CoverFill({ cover, position }: { cover: string; position: number }) {
  const gradient = gradientOf(cover);
  return gradient ? (
    <div className="h-full w-full" style={{ background: gradient }} />
  ) : (
    <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" style={{ objectPosition: `center ${position}%` }} />
  );
}
