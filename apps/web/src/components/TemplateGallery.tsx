import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Database, Download, FileText, LayoutTemplate, Search, Upload, X } from "lucide-react";
import { t, templateFileName, type GalleryTemplate, type PageSummary, type WorkspaceSummary } from "@nootion/shared";
import { api, ApiError } from "../lib/api";
import { keys, useRefreshPages, useWorkspaces } from "../lib/queries";
import { pageIcon } from "../lib/icons";
import { pageTitle } from "../lib/tree";
import { workspaceName } from "../lib/labels";
import { pickFiles } from "../editor/upload";
import { Button, ErrorText, Select, useClosing } from "./ui";
import { markNewPage } from "../lib/newPage";
import { useCloseOnBack } from "../lib/backClose";

/*
 * The template gallery: the ready-made templates, those shared with the whole server, and the template pages of
 * the spaces. Opened from an empty page (the template fills it) or from the command palette (a new page).
 */

export const galleryKey = ["gallery"] as const;

/** The gallery's list, and whether administrators left it on. */
export function useGallery(enabled = true) {
  return useQuery({
    queryKey: galleryKey,
    queryFn: () => api<{ enabled: boolean; templates: GalleryTemplate[] }>("/gallery"),
    enabled,
    staleTime: 60_000,
  });
}

/* ---------- Opening it from anywhere ---------- */

type Target = { pageId: string; pageTitle: string } | { workspaceId?: string };
let open: Target | null = null;
const listeners = new Set<() => void>();
const set = (v: Target | null) => {
  open = v;
  listeners.forEach((l) => l());
};
/** Opens the gallery: for an empty page (`pageId`), or to make a new page (in `workspaceId`, or the first space). */
export const openTemplateGallery = (target: Target = {}) => set(target);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Mounted once in the app: shows the gallery when something opens it. */
export function TemplateGalleryHost() {
  const target = useSyncExternalStore(subscribe, () => open);
  return target ? <TemplateGallery target={target} onClose={() => set(null)} /> : null;
}

/* ---------- The dialog ---------- */

type Filter = "all" | "work" | "personal" | "server" | "space";
const FILTERS: Filter[] = ["all", "work", "personal", "server", "space"];
const matches = (tpl: GalleryTemplate, f: Filter) =>
  f === "all" || (f === "server" ? tpl.source === "server" : f === "space" ? tpl.source === "space" : tpl.source === "builtin" && tpl.category === f);
const canAddPages = (w: WorkspaceSummary) => w.role === "owner" || w.role === "editor";

async function download(tpl: GalleryTemplate) {
  const file = await api<{ name: string }>(`/gallery/${encodeURIComponent(tpl.id)}/file`);
  const blob = new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = templateFileName(file.name || pageTitle(tpl.name));
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Sends a file to an import route (a form with the file and the other fields). */
export async function uploadTemplateFile<T>(url: string, file: File, fields: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("file", file);
  const res = await fetch(`/api${url}`, { method: "POST", body: form, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error, data.message ?? res.statusText);
  return data as T;
}

function TemplateGallery({ target, onClose }: { target: Target; onClose: () => void }) {
  const { closing, close } = useClosing(onClose);
  useCloseOnBack(close);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const refresh = useRefreshPages();
  const gallery = useGallery();
  const spaces = (useWorkspaces().data ?? []).filter(canAddPages);
  const intoPage = "pageId" in target ? target : null;
  const [workspaceId, setWorkspaceId] = useState<string>(() => ("workspaceId" in target && target.workspaceId) || "");
  const space = spaces.find((w) => w.id === workspaceId) ?? spaces.find((w) => w.kind === "personal") ?? spaces[0];
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.matchMedia?.("(hover: hover)").matches) searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const all = useMemo(
    () => (gallery.data?.templates ?? []).filter((tpl) => !(intoPage && tpl.source === "space" && tpl.id === intoPage.pageId)),
    [gallery.data, intoPage],
  );
  const filters = FILTERS.filter((f) => f === "all" || all.some((tpl) => matches(tpl, f)));
  const q = query.trim().toLowerCase();
  const list = all.filter((tpl) => matches(tpl, filter) && (!q || `${tpl.name} ${tpl.description}`.toLowerCase().includes(q)));
  const current = all.find((tpl) => tpl.id === selected) ?? null;

  async function use(tpl: GalleryTemplate) {
    setBusy(true);
    setError(null);
    try {
      const body = intoPage ? { id: tpl.id, pageId: intoPage.pageId } : { id: tpl.id, workspaceId: space?.id };
      const { pageId } = await api<{ pageId: string }>("/gallery/use", { method: "POST", body });
      await refresh();
      if (intoPage) await qc.invalidateQueries({ queryKey: keys.page(intoPage.pageId) });
      close();
      if (!intoPage) {
        markNewPage(pageId);
        navigate(`/page/${pageId}`);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function importFile() {
    const [file] = await pickFiles(".json,application/json");
    if (!file || !space) return;
    setBusy(true);
    setError(null);
    try {
      const { page } = await uploadTemplateFile<{ page: PageSummary }>("/gallery/import", file, { workspaceId: space.id });
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: galleryKey }), qc.invalidateQueries({ queryKey: ["page-templates"] })]);
      close();
      navigate(`/page/${page.id}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const filterLabel = (f: Filter) => t(`gallery.filter_${f}`);

  return (
    <div
      className="nt-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-2 pt-[6vh] sm:p-4 sm:pt-[8vh]"
      data-closing={closing || undefined}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-label={t("gallery.title")}
        className="nt-dialog flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
        data-template-gallery
      >
        {/* Header: title, where the template goes, search. */}
        <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 px-5 py-3.5 dark:border-neutral-800">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <LayoutTemplate size={18} className="text-neutral-500" /> {t("gallery.title")}
          </h2>
          <div className="ml-auto flex items-center gap-2 text-sm text-neutral-500">
            {intoPage ? (
              <span className="max-w-64 truncate" data-gallery-target>
                {t("gallery.intoPage", { title: pageTitle(intoPage.pageTitle) })}
              </span>
            ) : (
              spaces.length > 1 && (
                <label className="flex items-center gap-2">
                  <span>{t("gallery.createIn")}</span>
                  <Select value={space?.id ?? ""} onChange={(e) => setWorkspaceId(e.target.value)} data-gallery-space>
                    {spaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {workspaceName(w)}
                      </option>
                    ))}
                  </Select>
                </label>
              )
            )}
            <button type="button" onClick={close} aria-label={t("common.close")} className="rounded-md p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Filters, on wide screens. */}
          <nav
            className="hidden w-48 shrink-0 flex-col gap-0.5 border-r border-neutral-200 p-3 sm:flex dark:border-neutral-800"
            aria-label={t("gallery.filters")}
          >
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setFilter(f);
                  setSelected(null);
                }}
                aria-pressed={filter === f}
                className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm ${filter === f ? "bg-neutral-100 font-medium dark:bg-neutral-800" : "text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/60"}`}
                data-gallery-filter={f}
              >
                {filterLabel(f)}
                <span className="text-xs text-neutral-400">{all.filter((tpl) => matches(tpl, f)).length}</span>
              </button>
            ))}
            <div className="mt-auto pt-3">
              <button
                type="button"
                onClick={() => void importFile()}
                disabled={busy || !space}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm whitespace-nowrap text-neutral-600 hover:bg-neutral-50 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800/60"
                data-gallery-import
              >
                <Upload size={15} className="shrink-0" /> {t("gallery.import")}
              </button>
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            {current ? (
              <Details tpl={current} busy={busy} onBack={() => setSelected(null)} onUse={() => void use(current)} onError={setError} />
            ) : (
              <>
                <div className="flex flex-col gap-2 px-4 pt-3 sm:px-5">
                  <label className="flex items-center gap-2 rounded-md border border-neutral-200 px-2.5 py-1.5 focus-within:border-neutral-400 dark:border-neutral-700">
                    <Search size={15} className="shrink-0 text-neutral-400" />
                    <input
                      ref={searchRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t("gallery.search")}
                      aria-label={t("gallery.search")}
                      className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                      data-gallery-search
                    />
                  </label>
                  {/* Filters, on phones. */}
                  <div className="-mx-1 flex gap-1 overflow-x-auto pb-1 sm:hidden">
                    {filters.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        aria-pressed={filter === f}
                        className={`shrink-0 rounded-full border px-3 py-1 text-xs ${filter === f ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900" : "border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"}`}
                      >
                        {filterLabel(f)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => void importFile()}
                      className="shrink-0 rounded-full border border-dashed border-neutral-300 px-3 py-1 text-xs text-neutral-600 dark:border-neutral-700"
                    >
                      {t("gallery.import")}
                    </button>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-5" data-gallery-list>
                  {gallery.isLoading ? null : list.length === 0 ? (
                    <p className="py-12 text-center text-sm text-neutral-500">{q ? t("gallery.noResults") : t("gallery.empty")}</p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {list.map((tpl) => (
                        <li key={tpl.id}>
                          <Card tpl={tpl} onOpen={() => setSelected(tpl.id)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
            {!!error && (
              <div className="border-t border-neutral-200 px-5 py-2 dark:border-neutral-800">
                <ErrorText error={error} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const SOURCE_BADGE: Record<GalleryTemplate["source"], string> = {
  builtin: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  server: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  space: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300",
};

function Badge({ tpl }: { tpl: GalleryTemplate }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${SOURCE_BADGE[tpl.source]}`}>{t(`gallery.badge_${tpl.source}`)}</span>;
}

function Card({ tpl, onOpen }: { tpl: GalleryTemplate; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full w-full flex-col gap-2 rounded-lg border border-neutral-200 p-3.5 text-left transition hover:-translate-y-px hover:border-neutral-300 hover:shadow-sm dark:border-neutral-800 dark:hover:border-neutral-700"
      data-gallery-card={tpl.id}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-50 text-2xl dark:bg-neutral-800">{pageIcon(tpl.icon) ?? "📄"}</span>
        <Badge tpl={tpl} />
      </span>
      <span className="font-medium">{pageTitle(tpl.name)}</span>
      {tpl.description && <span className="line-clamp-2 text-sm text-neutral-500">{tpl.description}</span>}
      {tpl.contents.length > 0 && (
        <span className="mt-auto flex flex-wrap gap-1 pt-1">
          {tpl.contents.slice(0, 3).map((c, i) => (
            <span
              key={i}
              className="flex max-w-full items-center gap-1 truncate rounded bg-neutral-50 px-1.5 py-0.5 text-xs text-neutral-500 dark:bg-neutral-800"
            >
              {c.kind === "database" ? <Database size={11} /> : <FileText size={11} />} {pageTitle(c.title)}
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function Details({
  tpl,
  busy,
  onBack,
  onUse,
  onError,
}: {
  tpl: GalleryTemplate;
  busy: boolean;
  onBack: () => void;
  onUse: () => void;
  onError: (e: unknown) => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-5" data-gallery-details={tpl.id}>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
      >
        <ArrowLeft size={14} /> {t("gallery.back")}
      </button>
      <div className="flex items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-neutral-50 text-4xl dark:bg-neutral-800">
          {pageIcon(tpl.icon) ?? "📄"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold">{pageTitle(tpl.name)}</h3>
            <Badge tpl={tpl} />
          </div>
          {tpl.description && <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{tpl.description}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={onUse} disabled={busy} data-gallery-use>
          <LayoutTemplate size={15} /> {busy ? t("gallery.using") : t("gallery.use")}
        </Button>
        <Button
          variant="ghost"
          className="border border-neutral-300 dark:border-neutral-700"
          onClick={() => download(tpl).catch(onError)}
          data-gallery-download
        >
          <Download size={15} /> {t("gallery.download")}
        </Button>
      </div>
      {tpl.source !== "space" && (
        <div className="mt-6">
          <h4 className="mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">{t("gallery.contents")}</h4>
          {tpl.contents.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("gallery.contentsEmpty")}</p>
          ) : (
            <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {tpl.contents.map((c, i) => (
                <li key={i} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <span className="w-5 text-center">
                    {pageIcon(c.icon) ??
                      (c.kind === "database" ? (
                        <Database size={15} className="inline text-neutral-400" />
                      ) : (
                        <FileText size={15} className="inline text-neutral-400" />
                      ))}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{pageTitle(c.title)}</span>
                  <span className="text-xs text-neutral-400">
                    {c.kind === "database" ? `${t("gallery.database")} · ${t("gallery.rows", { count: c.rows ?? 0 })}` : t("gallery.page")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {tpl.source === "space" && <p className="mt-6 text-sm text-neutral-500">{t("gallery.spaceHelp")}</p>}
    </div>
  );
}
