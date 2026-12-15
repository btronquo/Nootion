import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { splitRowProperties, type CellValue, type CoverCredit, type DatabaseProperty, type PageSummary, type PropertiesDisplay, type PublicSiteView, type RelatedRow } from "@nootion/shared";
import { api } from "../lib/api";
import { buildTree, pageTitle, type TreeNode } from "../lib/tree";
import type { JSONContent } from "@tiptap/core";
import { PublicContent } from "../editor/PublicContent";
import { Cell } from "../database/Cell";
import { PropertyLabel } from "../database/RowProperties";
import { PublicDatabase } from "../database/DatabaseBlockView";
import { t } from "@nootion/shared";
import { MobileBar, SidebarLayout } from "../components/SidebarLayout";
import { CoverBanner } from "../components/PageCover";
import { PageGlyph, pageIcon } from "../lib/icons";
import { lockOf, PublicLock } from "./PublicLock";
import { usePageFontFamily } from "../lib/fonts";
import { domainSiteToken, publicPath } from "../lib/site";
import { SiteLayout } from "./PublicSite";

/** Read-only view of a page published with a public link. Works without an account. */
export function PublicPage() {
  const params = useParams();
  const token = params.token ?? domainSiteToken() ?? "";
  const pageId = params.pageId;
  const qc = useQueryClient();
  const site = useQuery({
    queryKey: ["public", token],
    queryFn: () => api<{ root: PageSummary; pages: PageSummary[]; site: PublicSiteView | null }>(`/public/${token}`),
    retry: false,
  });
  const currentId = pageId ?? site.data?.root.id;
  const page = useQuery({
    queryKey: ["public", token, currentId],
    queryFn: async () =>
      (
        await api<{
          page: PageSummary & {
            updatedAt: string;
            content: JSONContent | null;
            row: PublicRow | null;
            fullWidth: boolean;
            font?: string | null;
            propertiesDisplay?: PropertiesDisplay | null;
            cover: string | null;
            coverPosition: number;
            coverCredit?: CoverCredit | null;
            description?: string;
          };
        }>(`/public/${token}/pages/${currentId}`)
      ).page,
    enabled: !!currentId,
  });
  const fontFamily = usePageFontFamily(page.data?.font);

  if (site.isLoading) return null;
  const lock = lockOf(site.error);
  if (lock)
    return <PublicLock lock={lock} unlockPath={`/public/${token}/unlock`} onUnlocked={() => void qc.invalidateQueries({ queryKey: ["public", token] })} />;
  if (site.isError) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-neutral-500">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">{t("public.unavailable")}</h1>
          <p className="mt-2">{t("public.unavailableHelp")}</p>
        </div>
      </div>
    );
  }
  const { root, pages, site: siteView } = site.data!;
  const tree = buildTree([root, ...pages]);

  const body = (
    <>
      {page.data?.cover && <CoverBanner cover={page.data.cover} position={page.data.coverPosition} credit={page.data.coverCredit} />}
      <div
        className={`mx-auto px-5 pb-24 ${page.data?.cover ? "pt-6" : "pt-8 sm:pt-16"} sm:px-12 ${page.data?.fullWidth ? "max-w-none sm:px-24" : page.data?.kind === "database" ? "max-w-6xl" : "max-w-3xl"}`}
        style={page.data && page.data.kind !== "database" ? { fontFamily } : undefined}
      >
        {page.data && (
          <>
            {page.data.icon && <div className="mb-2 text-5xl">{pageIcon(page.data.icon)}</div>}
            <h1 className="text-3xl font-bold sm:text-4xl">{pageTitle(page.data.title)}</h1>
            {page.data.row && <PublicRowProperties key={page.data.id} row={page.data.row} token={token} rowId={page.data.id} display={page.data.propertiesDisplay ?? "shown"} />}
            {page.data.kind === "database" && page.data.description && (
              <p className="mt-2 whitespace-pre-wrap text-sm text-neutral-600 dark:text-neutral-300">{page.data.description}</p>
            )}
            {page.data.kind === "database" && (
              <div className="mt-6">
                <PublicDatabase id={page.data.id} token={token} />
              </div>
            )}
            {page.data.content && (
              <div className="mt-6">
                <PublicContent content={page.data.content} token={token} />
              </div>
            )}
          </>
        )}
        {page.isError && <p className="text-neutral-500">{t("page.notFound")}</p>}
      </div>
    </>
  );
  const footer = <footer className="pb-8 text-center text-xs text-neutral-400">{t("public.footer")}</footer>;

  // A mini-site: its header, search box, colour, the way between its pages.
  if (siteView)
    return (
      <SiteLayout site={siteView} token={token} tree={tree} root={root} currentId={currentId} pageTitle={page.data ? pageTitle(page.data.title) : null}>
        {body}
      </SiteLayout>
    );

  // A single page needs no sidebar.
  if (!pages.length)
    return (
      <main className="h-full overflow-y-auto">
        {body}
        {footer}
      </main>
    );
  return (
    <SidebarLayout
      sidebar={
        <div className="flex-1 overflow-y-auto p-2">
          <PublicTree nodes={tree} token={token} currentId={currentId} rootId={root.id} />
        </div>
      }
    >
      <MobileBar />
      {body}
      {footer}
    </SidebarLayout>
  );
}

interface PublicRow {
  properties: DatabaseProperty[];
  values: Record<string, CellValue>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

/** The properties of a public row: as its page shows them, without the ones hidden on it (no "N more" for visitors). */
function PublicRowProperties({ row, token, rowId, display }: { row: PublicRow; token: string; rowId: string; display: PropertiesDisplay }) {
  const [open, setOpen] = useState(display === "shown");
  if (display === "hidden") return null;
  const { shown } = splitRowProperties(
    row.properties.filter((p) => p.type !== "title"),
    row.values,
  );
  if (!shown.length) return null;
  return (
    <div className="mt-4 space-y-0.5 border-b border-neutral-200 pb-4 text-sm dark:border-neutral-800">
      {display === "collapsed" && (
        <button
          type="button"
          className="-ml-1 flex items-center gap-1 rounded px-1 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {t("rowProps.collapsed", { count: shown.length })}
        </button>
      )}
      {open &&
        shown.map((p) => (
          <div key={p.id} className="flex items-start gap-2">
            <PropertyLabel prop={p} />
            <div className="min-w-0 flex-1">
              <Cell
                prop={p}
                value={row.values[p.id] ?? null}
                rowId={rowId}
                people={{}}
                related={row.related}
                rollupTarget={row.rollupTargets[p.id]}
                rowHref={(id) => publicPath(token, id)}
                editable={false}
                variant="panel"
                onChange={() => {}}
                onCreateOption={() => Promise.reject(new Error("read-only"))}
                fileUrl={(id) => `/api/public/${token}/attachments/${id}`}
              />
            </div>
          </div>
        ))}
    </div>
  );
}

export function PublicTree({
  nodes,
  token,
  currentId,
  rootId,
  depth = 0,
}: {
  nodes: TreeNode[];
  token: string;
  currentId?: string;
  rootId: string;
  depth?: number;
}) {
  return (
    <ul>
      {nodes.map(({ page, children }) => (
        <li key={page.id}>
          <Link
            to={publicPath(token, page.id === rootId ? null : page.id)}
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-sm ${page.id === currentId ? "bg-neutral-200/80 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`}
            style={{ paddingLeft: 8 + depth * 12 }}
          >
            <span className="w-4 shrink-0 text-center">
              <PageGlyph icon={page.icon} kind={page.kind} />
            </span>
            <span className="truncate">{pageTitle(page.title)}</span>
          </Link>
          {children.length > 0 && <PublicTree nodes={children} token={token} currentId={currentId} rootId={rootId} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}
