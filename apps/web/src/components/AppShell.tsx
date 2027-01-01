import { useCallback, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useMatch,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  LogOut,
  Plus,
  Settings,
  Share2,
  Trash2,
  Users,
  User,
  Download,
  Search,
  Star,
  X,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Home,
  Bell,
  CalendarDays,
  Inbox,
  Library,
  ListChecks,
  Waypoints,
  RefreshCw,
  FileUp,
  ArrowLeftRight,
} from "lucide-react";
import { createPortal } from "react-dom";
import { switchServerAction } from "../lib/nativeApp";
import { FileImportDialog } from "./FileImport";
import {
  disablePush,
  useReminderNotifications,
  useReminders,
} from "../lib/reminders";
import { useCommentNotifications } from "../comments/queries";
import { t, type PageSummary, type WorkspaceSummary } from "@nootion/shared";
import { workspaceName } from "../lib/labels";
import { api, isOfflineError } from "../lib/api";
import {
  keys,
  useFavorites,
  useRefreshPages,
  useSharedPages,
  useWorkspacePages,
  useWorkspaces,
} from "../lib/queries";
import { useSession } from "../lib/session";
import { BrandLogo, useBranding } from "../lib/branding";
import { useUpdateStatus, useVersion } from "./UpdateNotice";
import { WhatsNewDialog } from "./WhatsNew";
import { OnboardingTour } from "./OnboardingTour";
import { buildTree, pageTitle } from "../lib/tree";
import { DRAG_TYPE, FAVORITE_TYPE, PageTree } from "./PageTree";
import { TabBar, useTabsSync } from "./TabBar";
import { PendingSpaceMoveDialog, readDraggedSpace, type PendingSpaceMove } from "./SpaceMove";
import { Avatar } from "./Avatar";
import { Button, CancelButton, ErrorText, Field, Modal } from "./ui";
import { usePlugins } from "../plugins/registry";
import { SearchDialog, useSearchShortcut } from "./SearchDialog";
import { useAppActions } from "./appActions";
import { TemplateGalleryHost } from "./TemplateGallery";
import {
  captureShortcutLabel,
  QuickCaptureDialog,
  useCaptureShortcut,
} from "./QuickCapture";
import { MobileBar, SidebarLayout } from "./SidebarLayout";
import { journalShortcutLabel, useDailyNotes, useJournalShortcut, useOpenDailyNote } from "./Journal";
import { PeekProvider, RowPeek } from "./RowPeek";
import { useIsTouch } from "../lib/mobile";
import { setCustomShortcuts, shortcutText } from "../lib/shortcuts";
import { clearOfflineData } from "../lib/offline";
import { SyncStatus } from "./SyncStatus";
import { markNewPage } from "../lib/newPage";
import { useLiveEvents } from "../lib/live";
import { PageGlyph } from "../lib/icons";
import { syncErrorText, useDesktopSync } from "../pages/SyncPage";

export function AppShell() {
  const { user, refresh } = useSession();
  // A guest only has the pages shared with them: no spaces, inbox, tasks, library or graph.
  const guest = user?.role === "guest";
  const version = useVersion();
  const branding = useBranding();
  const update = useUpdateStatus(user?.role === "admin").data;
  const updateWarning = !!update?.available && !update.dismissed;
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  // Loaded ahead: page editors wait for the plugins' blocks before opening.
  usePlugins();
  // The account's shortcuts, read by the keyboard handlers when a key is pressed.
  setCustomShortcuts(user?.shortcuts);
  useLiveEvents(!!user);
  useTabsSync(user?.id);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [searching, setSearching] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const touch = useIsTouch();
  // Pages have their own header, with the menu button.
  // Pages (and the home page) have their own header with the menu button.
  const onPageRoute = useMatch("/page/:id");
  const onHome = useMatch({ path: "/", end: true });
  const onPage = onPageRoute || onHome;
  useSearchShortcut(useCallback(() => setSearching(true), []));
  useCaptureShortcut(useCallback(() => setCapturing(true), []));
  const openDailyNote = useOpenDailyNote();
  // Daily notes are off until the person turns them on (My account, the palette or the guided tour).
  const dailyNotes = useDailyNotes().enabled;
  useJournalShortcut(useCallback(() => void (dailyNotes ? openDailyNote() : undefined), [dailyNotes, openDailyNote]));
  // "Capture" from the installed app's icon menu opens "/?capture".
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!params.has("capture")) return;
    setCapturing(true);
    setParams((p) => (p.delete("capture"), p), { replace: true });
  }, [params, setParams]);
  useReminderNotifications();
  // Reminders due and unread mentions or replies.
  const due =
    (useReminders().data?.filter((r) => r.due).length ?? 0) +
    (useCommentNotifications().data?.filter((n) => !n.read).length ?? 0);

  async function logout() {
    // This device stops receiving the account's reminders.
    await disablePush().catch(() => {});
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (e) {
      if (!isOfflineError(e)) throw e;
      return alert(e.message);
    }
    // Nothing of this account stays on the device.
    await clearOfflineData();
    await refresh();
    navigate("/login", { replace: true });
  }

  // In the Android app, which has no menu bar to go back to its server picker.
  const switchServer = switchServerAction();
  const syncLinks = useDesktopSync().data;
  const syncError = syncLinks?.find((l) => l.lastError)?.lastError;
  useAppActions({ capture: () => setCapturing(true), dailyNote: () => void openDailyNote(), newSpace: () => setCreatingWorkspace(true), hasSync: !!syncLinks });

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${isActive ? "bg-neutral-200/70 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`;

  const sidebar = (
    <>
      {/* The instance's own name and logo, once administrators set them ("Administration › Branding"). */}
      {(branding.customName || branding.logoUrl) && (
        <Link to="/" className="mx-2 mt-3 flex items-center gap-2 rounded-md px-2 py-1" data-sidebar-brand>
          <BrandLogo className="h-7 w-7 shrink-0 rounded" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[15px] font-bold tracking-tight">{branding.name}</span>
            {/* Nootion stays credited under the instance's own name. */}
            <span className="block truncate text-[11px] text-neutral-400" data-powered-by>
              {t("branding.poweredBy")}
            </span>
          </span>
        </Link>
      )}
      <Link
        to="/account"
        title={t("account.title")}
        className="m-2 flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
      >
        <Avatar name={user?.name ?? ""} url={user?.avatarUrl} size={26} />
        <span className="truncate text-sm font-semibold">{user?.name}</span>
      </Link>
      <SyncStatus className="mx-3 mb-2 w-fit" />
      <button
        onClick={() => setSearching(true)}
        className="mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-200/50 dark:text-neutral-400 dark:hover:bg-neutral-800/60"
      >
        <Search size={16} /> {t("search.button")}
        {!touch && shortcutText("search") && (
          <kbd className="ml-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
            {shortcutText("search")}
          </kbd>
        )}
      </button>
      {!guest && <button
        onClick={() => setCapturing(true)}
        className="mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-200/50 dark:text-neutral-400 dark:hover:bg-neutral-800/60"
        data-quick-capture-button
      >
        <Inbox size={16} /> {t("inbox.capture")}
        {!touch && captureShortcutLabel() && (
          <kbd className="ml-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
            {captureShortcutLabel()}
          </kbd>
        )}
      </button>}
      {dailyNotes && <button
        onClick={() => void openDailyNote()}
        className="mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-200/50 dark:text-neutral-400 dark:hover:bg-neutral-800/60"
        data-daily-note-button
      >
        <CalendarDays size={16} /> {t("journal.today")}
        {!touch && journalShortcutLabel() && (
          <kbd className="ml-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
            {journalShortcutLabel()}
          </kbd>
        )}
      </button>}
      <NavLink
        to="/"
        end
        className={({ isActive }) =>
          `mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${isActive ? "bg-neutral-200/70 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-600 dark:text-neutral-400"}`
        }
      >
        {guest ? <Share2 size={16} /> : <Home size={16} />} {guest ? t("sidebar.shared") : t("home.title")}
      </NavLink>
      <NavLink
        to="/reminders"
        className={({ isActive }) =>
          `mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${isActive ? "bg-neutral-200/70 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-600 dark:text-neutral-400"}`
        }
      >
        <Bell size={16} /> {t("reminders.title")}
        {due > 0 && (
          <span
            className="ml-auto rounded-full bg-red-600 px-1.5 text-[11px] font-semibold leading-[18px] text-white"
            data-reminders-due
          >
            {due}
          </span>
        )}
      </NavLink>
      {!guest && (
        [
          ["/tasks", <ListChecks size={16} key="i" />, t("tasks.title")],
          ["/pages", <Library size={16} key="i" />, t("library.title")],
          ["/graph", <Waypoints size={16} key="i" />, t("graph.title")],
        ] as const
      ).map(([to, icon, label]) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${isActive ? "bg-neutral-200/70 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-600 dark:text-neutral-400"}`
          }
        >
          {icon} {label}
        </NavLink>
      ))}
      <nav className="flex-1 space-y-5 px-2 py-2 md:overflow-y-auto">
        <FavoritesSection />
        {workspaces.data?.map((ws) => (
          <WorkspaceSection key={ws.id} workspace={ws} />
        ))}
        <SharedSection />
        {!guest && (
          <button
            onClick={() => setCreatingWorkspace(true)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-500 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
          >
            <Plus size={16} /> {t("workspace.new")}
          </button>
        )}
      </nav>
      <div className="space-y-0.5 border-t border-neutral-200 p-2 dark:border-neutral-800">
        {!guest && (
          <NavLink to="/trash" className={linkClass}>
            <Trash2 size={16} /> {t("trash.title")}
          </NavLink>
        )}
        {syncLinks && (
          <NavLink to="/sync" className={linkClass}>
            <RefreshCw size={16} /> {t("sync.title")}
            {syncError && (
              <span className="ml-auto text-amber-500" title={syncErrorText(syncError)} data-sync-warning>
                <AlertTriangle size={14} aria-label={syncErrorText(syncError)} />
              </span>
            )}
          </NavLink>
        )}
        <NavLink to="/account" className={linkClass}>
          <User size={16} /> {t("account.title")}
        </NavLink>
        {user?.role === "admin" && (
          <NavLink to="/admin" className={linkClass}>
            <Settings size={16} /> {t("admin.title")}
            {updateWarning && (
              <span
                className="ml-auto text-amber-500"
                title={t("update.available", {
                  version: update!.latest!.version,
                })}
                data-update-warning
              >
                <AlertTriangle
                  size={14}
                  aria-label={t("update.available", {
                    version: update!.latest!.version,
                  })}
                />
              </span>
            )}
          </NavLink>
        )}
        {switchServer && (
          <button
            onClick={switchServer}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
            data-switch-server
          >
            <ArrowLeftRight size={16} /> {t("auth.switchServer")}
          </button>
        )}
        <button
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
        >
          <LogOut size={16} /> {t("auth.logout")}
          {version && (
            <span
              className="ml-auto text-xs text-neutral-400"
              title={t("admin.version", { version })}
              data-version
            >
              v{version}
            </span>
          )}
        </button>
      </div>
    </>
  );

  return (
    <PeekProvider value={true}>
      <SidebarLayout sidebar={sidebar} top={<TabBar />}>
        {!onPage && (
          <MobileBar>
            <SyncStatus className="mr-1" />
            <button
              onClick={() => setSearching(true)}
              aria-label={t("search.button")}
              className="rounded-md p-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Search size={20} />
            </button>
          </MobileBar>
        )}
        <Outlet />
        <RowPeek />
        {creatingWorkspace && (
          <CreateWorkspaceDialog onClose={() => setCreatingWorkspace(false)} />
        )}
        {searching && <SearchDialog onClose={() => setSearching(false)} />}
        <WhatsNewDialog />
        <OnboardingTour />
        <TemplateGalleryHost />
        {capturing && !guest && <QuickCaptureDialog onClose={() => setCapturing(false)} />}
      </SidebarLayout>
    </PeekProvider>
  );
}

const FOLDED_KEY = "nootion:sidebar-folded";

function readFolded(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

/** Whether a sidebar section (favorites, a space, shared pages) is folded, kept on this device. */
function useSectionFold(section: string): [boolean, () => void] {
  const [folded, setFolded] = useState(() => readFolded().has(section));
  const toggle = useCallback(() => {
    const all = readFolded();
    const next = !all.has(section);
    if (next) all.add(section);
    else all.delete(section);
    try {
      if (all.size) localStorage.setItem(FOLDED_KEY, JSON.stringify([...all].slice(-200)));
      else localStorage.removeItem(FOLDED_KEY);
    } catch {
      // Storage full or blocked: folded for this visit only.
    }
    setFolded(next);
  }, [section]);
  return [folded, toggle];
}

function SectionHeader({
  icon,
  label,
  fold,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  /** Makes the name a button that folds or unfolds the section. */
  fold?: [boolean, () => void];
  children?: React.ReactNode;
}) {
  const title = (
    <>
      {icon}
      <span className="truncate">{label}</span>
    </>
  );
  const labelClass = "flex min-w-0 items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-neutral-500";
  return (
    <div className="group flex items-center justify-between px-2 pb-1">
      {fold ? (
        <button
          type="button"
          onClick={fold[1]}
          aria-expanded={!fold[0]}
          title={t(fold[0] ? "sidebar.unfoldSection" : "sidebar.foldSection", { name: label })}
          className={`${labelClass} -ml-1 rounded px-1 hover:bg-neutral-200/50 hover:text-neutral-700 dark:hover:bg-neutral-800/60 dark:hover:text-neutral-300`}
          data-section-fold
        >
          {title}
          <ChevronRight
            size={12}
            className={`shrink-0 transition-transform ${fold[0] ? "" : "rotate-90"} ${fold[0] ? "" : "opacity-0 group-hover:opacity-100 touch:opacity-100"}`}
            aria-hidden
          />
        </button>
      ) : (
        <span className={labelClass}>{title}</span>
      )}
      <span className="flex items-center gap-0.5">{children}</span>
    </div>
  );
}

function WorkspaceSection({ workspace }: { workspace: WorkspaceSummary }) {
  const pages = useWorkspacePages(workspace.id);
  const navigate = useNavigate();
  const refresh = useRefreshPages();
  const canEdit = workspace.role === "owner" || workspace.role === "editor";
  // A page dropped on the space's name goes to its top level, at the end; from another space, once confirmed.
  const [dropping, setDropping] = useState(false);
  const [pending, setPending] = useState<PendingSpaceMove | null>(null);
  const [importing, setImporting] = useState(false);
  const fold = useSectionFold(`space:${workspace.id}`);

  async function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropping(false);
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (!id) return;
    const source = readDraggedSpace(e.dataTransfer);
    if (source && source.workspaceId !== workspace.id) {
      setPending({ page: { id, title: source.title, workspaceId: source.workspaceId }, to: workspace.id, parentId: null });
      return;
    }
    await api(`/pages/${id}/move`, { method: "POST", body: { parentId: null } }).catch((err: Error) => alert(err.message));
    await refresh();
  }

  async function addPage() {
    const res = await api<{ page: PageSummary }>("/pages", {
      method: "POST",
      body: { workspaceId: workspace.id, parentId: null, title: "" },
    });
    await refresh();
    markNewPage(res.page.id);
    navigate(`/page/${res.page.id}`);
  }

  const iconBtn =
    "rounded p-0.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-800";
  return (
    <div>
      <div
        className={`rounded-md ${dropping ? "bg-blue-100 dark:bg-blue-950" : ""}`}
        data-space-drop={workspace.id}
        onDragOver={(e) => {
          if (!canEdit || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
      >
      <SectionHeader
        icon={
          workspace.kind === "personal" ? (
            <User size={12} />
          ) : (
            <Users size={12} />
          )
        }
        label={workspaceName(workspace)}
        fold={fold}
      >
        {workspace.kind === "shared" && (
          <Link
            to={`/workspace/${workspace.id}`}
            className={iconBtn}
            title={t("workspace.settings")}
          >
            <Settings size={13} />
          </Link>
        )}
        <a
          href={`/api/workspaces/${workspace.id}/export`}
          download
          className={iconBtn}
          title={t("workspace.export")}
        >
          <Download size={13} />
        </a>
        {canEdit && (
          <button onClick={() => setImporting(true)} className={iconBtn} title={t("fileImport.menu")} aria-label={t("fileImport.menu")} data-space-import>
            <FileUp size={13} />
          </button>
        )}
        {canEdit && (
          <button onClick={addPage} className={iconBtn} title={t("page.new")}>
            <Plus size={14} />
          </button>
        )}
      </SectionHeader>
      </div>
      {pending && <PendingSpaceMoveDialog move={pending} onClose={() => setPending(null)} />}
      {importing && createPortal(<FileImportDialog workspaceId={workspace.id} onClose={() => setImporting(false)} />, document.body)}
      {pages.data && !fold[0] && (
        <PageTree
          nodes={buildTree(pages.data)}
          all={pages.data}
          workspaceId={workspace.id}
          editable={canEdit}
        />
      )}
    </div>
  );
}

/** Starred pages, in the user's order: rows are dragged to reorder, and a page dragged from a tree is starred where it lands. */
function FavoritesSection() {
  const favorites = useFavorites();
  const qc = useQueryClient();
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  // Not dragged on touch screens, where a tap that moves a little would start a drag instead of opening the page.
  const touch = useIsTouch();
  const fold = useSectionFold("favorites");
  const pages = favorites.data ?? [];
  if (!pages.length) return null;

  async function unstar(id: string) {
    qc.setQueryData<PageSummary[]>(keys.favorites, (old) =>
      old?.filter((p) => p.id !== id),
    );
    await api(`/favorites/${id}`, { method: "DELETE" }).catch(() => {});
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  async function onDrop(e: React.DragEvent, target: string) {
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    setDrop(null);
    const moved =
      e.dataTransfer.getData(FAVORITE_TYPE) ||
      e.dataTransfer.getData(DRAG_TYPE);
    if (!moved || moved === target) return;
    try {
      if (!pages.some((p) => p.id === moved))
        await api(`/favorites/${moved}`, { method: "PUT" });
      const ids = pages.map((p) => p.id).filter((id) => id !== moved);
      ids.splice(ids.indexOf(target) + (after ? 1 : 0), 0, moved);
      await saveOrder(ids);
    } catch {
      // Offline or no longer readable: the server's order comes back below.
    }
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  /** Shown at once, then kept by the server. */
  async function saveOrder(ids: string[]) {
    const byId = new Map(pages.map((p) => [p.id, p]));
    qc.setQueryData<PageSummary[]>(keys.favorites, (old) =>
      old ? ids.flatMap((id) => byId.get(id) ?? []) : old,
    );
    await api("/favorites/order", { method: "POST", body: { pageIds: ids } });
  }

  /** The arrows of touch screens, where favorites are not dragged: one place up or down. */
  async function shift(id: string, by: -1 | 1) {
    const ids = pages.map((p) => p.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    try {
      await saveOrder(ids);
    } catch {
      // Offline: the server's order comes back below.
    }
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  return (
    <div>
      <SectionHeader icon={<Star size={12} />} label={t("favorites.title")} fold={fold} />
      {!fold[0] && pages.map((page, index) => {
        const line =
          drop?.id === page.id
            ? drop.after
              ? "shadow-[inset_0_-2px_0_0] shadow-blue-500"
              : "shadow-[inset_0_2px_0_0] shadow-blue-500"
            : "";
        return (
          <div
            key={page.id}
            draggable={!touch}
            onDragStart={(e) => {
              e.dataTransfer.setData(FAVORITE_TYPE, page.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (
                !e.dataTransfer.types.includes(FAVORITE_TYPE) &&
                !e.dataTransfer.types.includes(DRAG_TYPE)
              )
                return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setDrop({
                id: page.id,
                after: e.clientY > box.top + box.height / 2,
              });
            }}
            onDragLeave={() => setDrop(null)}
            onDrop={(e) => onDrop(e, page.id)}
            className={`group flex items-center rounded-md pr-1 ${line}`}
            data-favorite={page.id}
          >
            <NavLink
              to={`/page/${page.id}`}
              draggable={touch ? false : undefined}
              className={({ isActive }) =>
                `flex min-w-0 flex-1 items-center gap-1.5 rounded py-1 pl-2 pr-1 text-sm touch:py-2 ${isActive ? "bg-neutral-200/80 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`
              }
            >
              <span className="w-4 shrink-0 text-center">
                <PageGlyph icon={page.icon} kind={page.kind} />
              </span>
              <span className="truncate">{pageTitle(page.title)}</span>
            </NavLink>
            {touch && pages.length > 1 && (
              <>
                <button
                  className="shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 disabled:opacity-30 dark:hover:bg-neutral-800"
                  onClick={() => void shift(page.id, -1)}
                  disabled={index === 0}
                  title={t("favorites.moveUp")}
                  aria-label={t("favorites.moveUp")}
                  data-favorite-up
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  className="shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 disabled:opacity-30 dark:hover:bg-neutral-800"
                  onClick={() => void shift(page.id, 1)}
                  disabled={index === pages.length - 1}
                  title={t("favorites.moveDown")}
                  aria-label={t("favorites.moveDown")}
                  data-favorite-down
                >
                  <ChevronDown size={14} />
                </button>
              </>
            )}
            <button
              className="hidden shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 group-hover:block touch:block dark:hover:bg-neutral-800"
              onClick={() => unstar(page.id)}
              title={t("favorites.remove")}
              aria-label={t("favorites.remove")}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SharedSection() {
  const shared = useSharedPages();
  const fold = useSectionFold("shared");
  if (!shared.data?.length) return null;
  return (
    <div>
      <SectionHeader icon={<Share2 size={12} />} label={t("sidebar.shared")} fold={fold} />
      {!fold[0] && (
        <PageTree
          nodes={buildTree(shared.data)}
          all={shared.data}
          workspaceId=""
          editable={false}
        />
      )}
    </div>
  );
}

function CreateWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  return (
    <Modal title={t("workspace.new")} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const res = await api<{ workspace: WorkspaceSummary }>(
              "/workspaces",
              { method: "POST", body: { name } },
            );
            await qc.invalidateQueries({ queryKey: keys.workspaces });
            onClose();
            navigate(`/workspace/${res.workspace.id}`);
          } catch (err) {
            setError(err);
          }
        }}
      >
        <Field
          label={t("workspace.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("workspace.namePlaceholder")}
          required
          autoFocus
        />
        <p className="text-sm text-neutral-500">{t("workspace.newHelp")}</p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <CancelButton onClose={onClose} />
          <Button type="submit">{t("common.create")}</Button>
        </div>
      </form>
    </Modal>
  );
}
