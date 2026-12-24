import { useEffect, useRef, useState, type DragEvent } from "react";
import { NavLink, useMatch, useNavigate } from "react-router-dom";
import { ChevronRight, MoreHorizontal, Plus } from "lucide-react";
import type { PageSummary } from "@nootion/shared";
import { api } from "../lib/api";
import { useRefreshPages } from "../lib/queries";
import { pageTitle, type TreeNode } from "../lib/tree";
import { t } from "@nootion/shared";
import { PageMenu, type MenuAnchor } from "./PageMenu";
import { PageGlyph } from "../lib/icons";
import { useIsTouch } from "../lib/mobile";
import { DRAG_SPACE_TYPE, PendingSpaceMoveDialog, readDraggedSpace, type PendingSpaceMove } from "./SpaceMove";
import { markNewPage } from "../lib/newPage";
import { ancestorsOf, isTreeOpen, setTreeOpen, useTreeOpen } from "../lib/treeOpen";

export const DRAG_TYPE = "application/x-nootion-page";
/** A starred page dragged from the favorites. */
export const FAVORITE_TYPE = "application/x-nootion-favorite";

type DropZone = "before" | "inside" | "after";

interface TreeProps {
  nodes: TreeNode[];
  workspaceId: string;
  /** False for read-only trees (no add, trash or drag). */
  editable: boolean;
  /** Pages of the whole tree, used to forbid dropping a page into its own subtree. */
  all: PageSummary[];
}

/** Unfolds the tree down to the page on screen when it opens, and brings it into sight. */
function useReveal(all: PageSummary[]) {
  const list = useRef<HTMLUListElement>(null);
  const current = useMatch("/page/:id")?.params.id;
  const above = current ? ancestorsOf(all, current)?.join() : undefined;
  useEffect(() => {
    if (above === undefined) return;
    if (above) setTreeOpen(above.split(","), true);
    const frame = requestAnimationFrame(() => list.current?.querySelector("[aria-current='page']")?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [current, above]);
  return list;
}

export function PageTree(props: TreeProps) {
  const list = useReveal(props.all);
  if (props.nodes.length === 0) return <p className="px-2 py-1 text-xs text-neutral-400">{t("tree.empty")}</p>;
  return (
    <ul ref={list}>
      {props.nodes.map((n) => (
        <PageTreeItem key={n.page.id} node={n} depth={0} {...props} />
      ))}
    </ul>
  );
}

function isInside(all: PageSummary[], pageId: string, ancestorId: string): boolean {
  const byId = new Map(all.map((p) => [p.id, p]));
  let cur = byId.get(pageId);
  while (cur) {
    if (cur.id === ancestorId) return true;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return false;
}

function PageTreeItem({ node, depth, workspaceId, editable, all }: TreeProps & { node: TreeNode; depth: number }) {
  const [drop, setDrop] = useState<DropZone | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [pending, setPending] = useState<PendingSpaceMove | null>(null);
  // On touch screens a row is not dragged: a tap that moves a little would start a drag instead of opening the page.
  const touch = useIsTouch();
  const navigate = useNavigate();
  const refresh = useRefreshPages();
  const { page, children } = node;
  const open = useTreeOpen(page.id);
  const setOpen = (on: boolean) => setTreeOpen([page.id], on);

  async function addChild() {
    const res = await api<{ page: PageSummary }>("/pages", { method: "POST", body: { workspaceId, parentId: page.id, title: "" } });
    setOpen(true);
    await refresh();
    markNewPage(res.page.id);
    navigate(`/page/${res.page.id}`);
  }

  async function rename(title: string) {
    setRenaming(false);
    if (title === page.title) return;
    await api(`/pages/${page.id}`, { method: "PATCH", body: { title } }).catch((err) => alert(err.message));
    await refresh();
  }

  function zoneFor(e: DragEvent<HTMLElement>): DropZone {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height;
    return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
  }

  async function onDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    const zone = zoneFor(e);
    setDrop(null);
    const draggedId = e.dataTransfer.getData(DRAG_TYPE);
    if (!draggedId || draggedId === page.id || isInside(all, page.id, draggedId)) return;
    // From another space's tree: asked first, since who can see it changes.
    const source = readDraggedSpace(e.dataTransfer);
    const crossing = !!source && source.workspaceId !== workspaceId;
    let body: { parentId: string | null; index?: number };
    if (zone === "inside") {
      body = { parentId: page.id };
      setOpen(true);
    } else {
      const siblings = all
        .filter((p) => p.parentId === page.parentId && p.id !== draggedId)
        .sort((a, b) => a.position - b.position);
      const idx = siblings.findIndex((p) => p.id === page.id);
      body = { parentId: page.parentId, index: zone === "before" ? idx : idx + 1 };
    }
    if (crossing) {
      setPending({ page: { id: draggedId, title: source.title, workspaceId: source.workspaceId }, to: workspaceId, ...body });
      return;
    }
    await api(`/pages/${draggedId}/move`, { method: "POST", body }).catch((err) => alert(err.message));
    await refresh();
  }

  const dropStyle =
    drop === "inside" ? "bg-blue-100 dark:bg-blue-950" : drop === "before" ? "shadow-[inset_0_2px_0_#3b82f6]" : drop === "after" ? "shadow-[inset_0_-2px_0_#3b82f6]" : "";

  return (
    <li>
      <div
        className={`group flex items-center rounded-md pr-1 ${dropStyle}`}
        style={{ paddingLeft: depth * 12 }}
        draggable={editable && !touch}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, page.id);
          e.dataTransfer.setData(DRAG_SPACE_TYPE, JSON.stringify({ workspaceId: page.workspaceId, title: page.title }));
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (!editable || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          setDrop(zoneFor(e));
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <button
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-neutral-400 touch:h-8 touch:w-8 hover:bg-neutral-200 dark:hover:bg-neutral-800"
          onClick={() => setOpen(!isTreeOpen(page.id))}
          aria-label={open ? t("tree.collapse") : t("tree.expand")}
        >
          <ChevronRight size={14} className={`transition-transform duration-(--nt-dur-base) ease-(--nt-ease-out) ${open ? "rotate-90" : ""} ${children.length ? "" : "opacity-30"}`} />
        </button>
        {renaming ? (
          <input
            autoFocus
            defaultValue={page.title}
            aria-label={t("common.rename")}
            className="min-w-0 flex-1 rounded border border-blue-500 bg-white px-1 py-0.5 text-sm outline-none dark:bg-neutral-900"
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => void rename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
        <NavLink
          to={`/page/${page.id}`}
          draggable={touch ? false : undefined}
          className={({ isActive }) =>
            `flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-sm touch:py-2 ${isActive ? "bg-neutral-200/80 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`
          }
        >
          <span className="w-4 shrink-0 text-center">
            <PageGlyph icon={page.icon} kind={page.kind} />
          </span>
          <span className="truncate">{pageTitle(page.title)}</span>
        </NavLink>
        )}
        <span className={`shrink-0 items-center group-hover:flex touch:flex ${menu ? "flex" : "hidden"}`}>
          <button
            className="rounded p-1 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800"
            onClick={(e) => setMenu(e.currentTarget)}
            title={t("page.options")}
            aria-label={t("page.options")}
            aria-haspopup="menu"
          >
            <MoreHorizontal size={14} />
          </button>
          {editable && (
            <button className="rounded p-1 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800" onClick={addChild} title={t("tree.addSubpage")}>
              <Plus size={14} />
            </button>
          )}
        </span>
      </div>
      {pending && <PendingSpaceMoveDialog move={pending} onClose={() => setPending(null)} />}
      {menu && <PageMenu page={page} all={all} anchor={menu} editable={editable} onClose={() => setMenu(null)} onRename={() => setRenaming(true)} />}
      {open && children.length > 0 && (
        <ul className="nt-unfold">
          {children.map((c) => (
            <PageTreeItem key={c.page.id} node={c} depth={depth + 1} workspaceId={workspaceId} editable={editable} all={all} nodes={[]} />
          ))}
        </ul>
      )}
    </li>
  );
}
