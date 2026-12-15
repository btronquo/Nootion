import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { Bot, Check, History, RotateCcw, X } from "lucide-react";
import {
  atLeast,
  diffBlocks,
  intlLocale,
  t,
  type BlockChange,
  type ClientPluginInfo,
  type PageDetail,
  type PageVersion,
  type RestoreBlockResult,
} from "@nootion/shared";
import { api } from "../lib/api";
import { keys, useRefreshPages } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { baseExtensions } from "../editor/extensions";
import { usePlugins } from "../plugins/registry";
import { formatMentionDate } from "../lib/reminders";
import { useSession } from "../lib/session";
import { askConfirm } from "../lib/confirm";

interface Node {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
}

const when = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short" });

/** Lines of text of a document, one per block, with list and heading markers: what the history compares. */
function textLines(node: Node | null | undefined, prefix = ""): string[] {
  if (!node) return [];
  const children = node.content ?? [];
  if (children.some((c) => c.type === "text" || c.type === "hardBreak" || c.type === "pageMention" || c.type === "dateMention")) {
    const text = children
      .map(
        (c) =>
          c.text ??
          (c.type === "pageMention" ? `@${String(c.attrs?.title ?? "")}` : c.type === "dateMention" ? `@${formatMentionDate(String(c.attrs?.date))}` : " "),
      )
      .join("");
    const mark = node.type === "heading" ? `${"#".repeat(Number(node.attrs?.level) || 1)} ` : "";
    return [`${prefix}${mark}${text}`];
  }
  if (!children.length) {
    if (node.type === "paragraph" || node.type === "hardBreak" || node.type === "doc") return [];
    const label = node.type === "pageLink" ? `📄 ${String(node.attrs?.title ?? "")}` : node.type === "image" ? "🖼" : node.type;
    return [`${prefix}[${label}]`];
  }
  const marker = node.type === "listItem" ? "• " : node.type === "taskItem" ? (node.attrs?.checked ? "☑ " : "☐ ") : node.type === "blockquote" ? "> " : "";
  return children.flatMap((c, i) => textLines(c, marker ? (i === 0 ? prefix + marker : prefix + "  ") : prefix));
}

const fetchVersion = (pageId: string, id: string) => api<{ content: Node; title: string }>(`/pages/${pageId}/history/${id}`);

/** The page's versions: each one shown as it was or as what changed in it, and restored if wanted. */
export function HistoryDialog({ page, onClose }: { page: PageDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const refresh = useRefreshPages();
  const list = useQuery({
    queryKey: ["history", page.id],
    queryFn: async () => (await api<{ versions: PageVersion[] }>(`/pages/${page.id}/history`)).versions,
    staleTime: 0,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [changes, setChanges] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const versions = list.data ?? [];
  const current = versions.find((v) => v.id === selected) ?? versions[0];
  const previous = current ? versions[versions.indexOf(current) + 1] : undefined;
  // A locked page is restored once it is unlocked.
  const canRestore = atLeast(page.role, "editor") && !page.locked;
  // One block of an older version can be put back on its own (unless turned off in My account).
  const { user } = useSession();
  const blockRestore = canRestore && page.kind !== "database" && user?.blockRestore !== false;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const version = useQuery({
    queryKey: ["history", page.id, current?.id],
    queryFn: () => fetchVersion(page.id, current!.id),
    enabled: !!current,
    staleTime: Infinity,
  });
  const before = useQuery({
    queryKey: ["history", page.id, previous?.id],
    queryFn: () => fetchVersion(page.id, previous!.id),
    enabled: !!previous,
    staleTime: Infinity,
  });

  async function restore() {
    if (!current || !(await askConfirm(t("history.confirmRestore", { date: when(current.createdAt) })))) return;
    setRestoring(true);
    try {
      await api(`/pages/${page.id}/history/${current.id}/restore`, { method: "POST" });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.page(page.id) }), qc.invalidateQueries({ queryKey: ["history", page.id] }), refresh()]);
      onClose();
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div
      className="nt-backdrop fixed inset-0 z-50 flex flex-col bg-white dark:bg-neutral-900"
      role="dialog"
      aria-modal="true"
      aria-label={t("history.title")}
      data-history
    >
      <header className="flex items-center gap-2 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <History size={16} className="text-neutral-500" />
        <h2 className="min-w-0 flex-1 truncate font-semibold">
          {t("history.title")} · {pageTitle(page.title)}
        </h2>
        <button onClick={onClose} aria-label={t("common.close")} className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
          <X size={18} />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <section className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-10">
          {!versions.length && list.isSuccess && <p className="text-sm text-neutral-500">{t("history.empty")}</p>}
          {current && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
                  <input type="checkbox" role="switch" className="h-4 w-4 accent-blue-600" checked={changes} onChange={(e) => setChanges(e.target.checked)} />
                  {t("history.changes")}
                </label>
                {canRestore && current !== versions[0] && (
                  <button
                    onClick={restore}
                    disabled={restoring}
                    className="ml-auto flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <RotateCcw size={14} /> {t("history.restore")}
                  </button>
                )}
              </div>
              <h1 className="mb-4 text-3xl font-bold">{pageTitle(version.data?.title ?? current.title)}</h1>
              {version.data &&
                (changes && previous ? (
                  <Changes
                    before={before.data?.content}
                    after={version.data.content}
                    loading={!before.data}
                    restore={blockRestore ? { pageId: page.id, from: previous.id, to: current.id, keep: () => setSelected(current.id) } : undefined}
                  />
                ) : (
                  <>
                    {changes && <p className="mb-3 text-sm text-neutral-500">{t("history.firstVersion")}</p>}
                    <ReadOnly content={version.data.content as JSONContent} />
                  </>
                ))}
            </>
          )}
        </section>
        <aside className="max-h-48 shrink-0 overflow-y-auto border-b border-neutral-200 p-2 md:max-h-none md:w-72 md:border-b-0 md:border-l dark:border-neutral-800">
          {versions.map((v, i) => (
            <button
              key={v.id}
              onClick={() => setSelected(v.id)}
              aria-current={v === current}
              data-version={v.id}
              className={`mb-0.5 block w-full rounded px-3 py-2 text-left text-sm ${v === current ? "bg-blue-50 dark:bg-blue-950/50" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`}
            >
              <span className="block font-medium">{when(v.createdAt)}</span>
              {i === 0 && <span className="mr-1 text-xs text-green-700 dark:text-green-400">{t("history.latest")}</span>}
              {v.authors.length > 0 && <span className="text-xs text-neutral-500">{v.authors.map((a) => a.name).join(", ")}</span>}
              {v.agent && (
                <span className="block text-xs text-violet-700 dark:text-violet-400" title={t("history.agentHint")} data-version-agent>
                  <Bot size={12} className="mr-1 inline" />
                  {t("history.agent", { name: v.agent })}
                </span>
              )}
              {v.restoredFrom && (
                <span className="block text-xs text-amber-700 dark:text-amber-400">{t("history.restored", { date: when(v.restoredFrom) })}</span>
              )}
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}

/** The lines of one block, as `textLines` writes them (a list item keeps its marker). */
const blockLines = (c: BlockChange) => textLines(c.block.list ? { ...c.block.list, content: [c.block.node] } : c.block.node);

/** Putting a removed block back: the page, the version it is in, the one shown, and how to stay on the latter. */
type BlockRestore = { pageId: string; from: string; to: string; keep: () => void };

type Shown = { kind: "fold"; count: number } | { kind: "change"; change: BlockChange };

/**
 * What changed in a version compared to the one before: added blocks in green, removed ones struck in red. With
 * `restore`, a removed block can be put back into the page on its own, in place of what it became if it was changed.
 */
function Changes({ before, after, loading, restore }: { before: Node | undefined; after: Node; loading: boolean; restore?: BlockRestore }) {
  const changes = useMemo(() => diffBlocks(before, after), [before, after]);
  if (loading) return null;
  if (!changes.some((c) => c.kind !== "same")) return <p className="text-sm text-neutral-500">{t("history.noChange")}</p>;
  // Long runs of unchanged blocks are folded, keeping two blocks of context around each change.
  const shown: Shown[] = [];
  let run: BlockChange[] = [];
  const flush = (end: boolean) => {
    const keepStart = shown.length ? 2 : 0;
    const keepEnd = end ? 0 : 2;
    const wrap = (cs: BlockChange[]) => cs.map((change): Shown => ({ kind: "change", change }));
    if (run.length > keepStart + keepEnd + 1)
      shown.push(
        ...wrap(run.slice(0, keepStart)),
        { kind: "fold", count: run.slice(keepStart, run.length - keepEnd).reduce((n, c) => n + Math.max(1, blockLines(c).length), 0) },
        ...wrap(run.slice(run.length - keepEnd)),
      );
    else shown.push(...wrap(run));
    run = [];
  };
  for (const c of changes) {
    if (c.kind === "same") run.push(c);
    else {
      flush(false);
      shown.push({ kind: "change", change: c });
    }
  }
  flush(true);
  return (
    <div className="space-y-0.5 font-[inherit] text-[15px] leading-relaxed" data-diff>
      {shown.map((l, i) =>
        l.kind === "fold" ? (
          <div key={i} className="py-1 text-xs text-neutral-400">
            ⋯ {t("history.unchanged", { count: l.count })}
          </div>
        ) : (
          <ChangedBlock key={i} change={l.change} restore={l.change.kind === "removed" ? restore : undefined} />
        ),
      )}
    </div>
  );
}

function ChangedBlock({ change, restore }: { change: BlockChange; restore?: BlockRestore }) {
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | RestoreBlockResult["result"]>("idle");
  const lines = blockLines(change);
  const { kind } = change;
  const style =
    kind === "added"
      ? "bg-green-100 text-green-900 dark:bg-green-950/60 dark:text-green-200"
      : kind === "removed"
        ? "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200"
        : "text-neutral-600 dark:text-neutral-400";

  async function put() {
    if (!restore) return;
    setState("busy");
    try {
      const body = { path: change.block.path, ...(change.replaces ? { replaces: { versionId: restore.to, path: change.replaces.path } } : {}) };
      const res = await api<RestoreBlockResult>(`/pages/${restore.pageId}/history/${restore.from}/restore-block`, { method: "POST", body });
      setState(res.result);
      // Stay on this version while the new one (the page with the block back) shows in the list.
      restore.keep();
      // The new version (the page with the block back) shows in the list.
      void qc.invalidateQueries({ queryKey: ["history", restore.pageId], exact: true });
    } catch (e) {
      setState("idle");
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  const label = change.replaces ? t("history.restoreBlockOlder") : t("history.restoreBlock");
  return (
    <div data-change={kind} data-block-path={change.block.path.join(".")} className={`group relative rounded ${style}`}>
      {(lines.length ? lines : [""]).map((text, k) => (
        <div key={k} className={`whitespace-pre-wrap px-2 ${restore ? "pr-10 sm:pr-48" : ""} ${kind === "removed" ? "line-through" : ""}`}>
          {text || " "}
        </div>
      ))}
      {restore && (
        <div className="absolute right-1 top-0.5 flex items-center">
          {state === "inserted" || state === "replaced" || state === "already" ? (
            <span
              className="flex items-center gap-1 rounded bg-white/90 px-1.5 py-0.5 text-xs text-green-700 no-underline dark:bg-neutral-900/90 dark:text-green-400"
              role="status"
              data-block-restored={state}
            >
              <Check size={12} /> {state === "already" ? t("history.blockAlready") : t("history.blockRestored")}
            </span>
          ) : (
            <button
              onClick={() => void put()}
              disabled={state === "busy"}
              title={change.replaces ? t("history.restoreBlockOlderHint") : t("history.restoreBlockHint")}
              aria-label={label}
              data-restore-block
              className="flex items-center gap-1 rounded border border-red-200 bg-white px-1.5 py-0.5 text-xs text-neutral-700 shadow-sm hover:bg-neutral-50 disabled:opacity-50 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 dark:border-red-900 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <RotateCcw size={12} />
              <span className="hidden sm:inline">{label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ReadOnly({ content }: { content: JSONContent }) {
  const plugins = usePlugins();
  if (!plugins.data && !plugins.isError) return null;
  return <ReadOnlyEditor content={content} plugins={plugins.data ?? []} />;
}

function ReadOnlyEditor({ content, plugins }: { content: JSONContent; plugins: ClientPluginInfo[] }) {
  const editor = useEditor(
    { editable: false, content, extensions: baseExtensions({ collaborative: false, plugins }), editorProps: { attributes: { class: "nootion-content" } } },
    [content, plugins],
  );
  return <EditorContent editor={editor} />;
}
