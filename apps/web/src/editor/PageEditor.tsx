import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { PAGE_DB_PREFIX } from "../lib/offline";
import { collabUrl, useAppOutdated, watchOutdated } from "../lib/collab";
import { api, useOnline } from "../lib/api";
import { NodeSelection } from "@tiptap/pm/state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { Bold, Code, Italic, Link as LinkIcon, MessageSquarePlus, Strikethrough, Underline } from "lucide-react";
import type { BlockReferences, GroupSummary, PageDetail, PageSummary, UserDirectoryEntry } from "@nootion/shared";
import { markSaved } from "../lib/saved";
import { useSession } from "../lib/session";
import { keys, searchRowsToMention, useGroups, useRefreshPages, useUserDirectory } from "../lib/queries";
import { baseExtensions } from "./extensions";
import { LinkPreview } from "./LinkPreview";
import { typedLinkAddress } from "./linkTargets";
import { createSuggestionExtension } from "./suggestion";
import { blockRefItems } from "./blockRefSearch";
import { mentionItems, slashItems, type CommandContext } from "./commands";
import { insertFiles } from "./upload";
import { usePlugins } from "../plugins/registry";
import { schemaKey, useContentGuard, type ContentGuard } from "./contentGuard";
import type { ClientPluginInfo } from "@nootion/shared";
import { t } from "@nootion/shared";
import { MobileToolbar } from "./MobileToolbar";
import { SelectionPanels } from "./selectionPanel";
import { PluginSelectionButtons } from "../plugins/SelectionMenus";
import { PagePanels } from "../plugins/PagePanels";
import { TextColorButton } from "./TextColorMenu";
import { CalloutIconMenu } from "./CalloutIconMenu";
import { BlockHandle } from "./BlockHandle";
import { BlockShortcuts } from "./blockActions";
import { BlockSelection, BlockSelectionKeys, blockRange } from "./blockSelection";
import { SelectionSync } from "./selectionSync";
import { MoveToPage, moveToPageKey, undoMove, type LastMove } from "./moveToPage";
import { BlockFlash, EditTracking, findBlockById, findTaskByRank, flashBlock } from "./blockAttrs";
import { BlockReferenceBadges, citationAt, citeInSynced, setBlockReferenceCounts } from "./blockReferences";
import { BlockReferencesPopover } from "./BlockReferencesPopover";
import { useIsTouch } from "../lib/mobile";
import type { CommentThread } from "@nootion/shared";
import { CommentHighlights, selectionAnchor, setCommentHighlights } from "../comments/highlights";
import type { DraftAnchor } from "../comments/CommentsPanel";
import { SkeletonLines } from "../components/Skeleton";
import { markNewPage } from "../lib/newPage";
import { belowPageHeader } from "../lib/stickyHeader";

/** What the editor needs to show comments: the threads, the open one, and what to do on a click or a new comment. */
export interface EditorComments {
  threads: CommentThread[];
  active: string | null;
  canComment: boolean;
  onOpen: (threadId: string) => void;
  onComment: (draft: DraftAnchor) => void;
}

const COLORS = ["#e11d48", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#c026d3"];
export function colorFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

interface Peer {
  clientId: number;
  name: string;
  color: string;
}

/**
 * Collaborative editor of a page body. Creates one Yjs document and connection per page.
 * The document is also kept in the browser (IndexedDB): the page opens and can be edited offline,
 * and the changes merge with everyone else's when the connection comes back.
 */
/** `onEmpty` hears whether the page has no content yet (to offer templates). */
export function PageEditor({
  page,
  canEdit,
  onEmpty,
  comments,
}: {
  page: PageDetail;
  canEdit: boolean;
  onEmpty?: (empty: boolean) => void;
  comments?: EditorComments;
}) {
  const [collab, setCollab] = useState<{ doc: Y.Doc; provider: HocuspocusProvider; local: IndexeddbPersistence } | null>(null);
  const plugins = usePlugins();
  useEffect(() => {
    const doc = new Y.Doc();
    const local = new IndexeddbPersistence(PAGE_DB_PREFIX + page.id, doc);
    const provider = new HocuspocusProvider({ url: collabUrl(), name: page.id, document: doc, token: "session" });
    const unwatch = watchOutdated(provider);
    setCollab({ doc, provider, local });
    return () => {
      unwatch();
      provider.destroy();
      void local.destroy();
      doc.destroy();
    };
  }, [page.id]);
  // The editor's schema needs the plugins' blocks: without them, their blocks would be dropped from the page.
  if (plugins.isError) return <p className="text-sm text-red-600">{t("editor.pluginsFailed")}</p>;
  if (!collab || !plugins.data) return null;
  return (
    <GuardedEditor
      key={page.id}
      page={page}
      canEdit={canEdit}
      onEmpty={onEmpty}
      comments={comments}
      doc={collab.doc}
      provider={collab.provider}
      local={collab.local}
      plugins={plugins.data}
    />
  );
}

/**
 * The editor, built again with a new schema when the page holds blocks it doesn't have (a plugin installed since the
 * app was loaded…): see useContentGuard. Also when the list of plugins changes, as their blocks are in the schema.
 */
function GuardedEditor(props: Omit<Parameters<typeof CollabEditor>[0], "guard" | "onContentError">) {
  const { guard, onContentError } = useContentGuard(props.doc);
  return <CollabEditor key={`${guard.generation}:${schemaKey(props.plugins)}`} {...props} guard={guard} onContentError={onContentError} />;
}

function CollabEditor({
  page,
  canEdit,
  onEmpty,
  comments,
  doc,
  provider,
  local,
  plugins,
  guard,
  onContentError,
}: {
  page: PageDetail;
  canEdit: boolean;
  onEmpty?: (empty: boolean) => void;
  comments?: EditorComments;
  doc: Y.Doc;
  provider: HocuspocusProvider;
  local: IndexeddbPersistence;
  plugins: ClientPluginInfo[];
  guard: ContentGuard;
  onContentError: (props: { editor: Editor }) => void;
}) {
  const { user } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  // "/page" opens the subpage it makes, ready to be named, when the person chose so (read when the command runs).
  const nameNewPages = useRef(true);
  nameNewPages.current = user?.nameNewPages !== false;
  // Loaded ahead, for "@" mentions of people.
  useUserDirectory();
  useGroups(!!user && user.role !== "guest");
  const refreshPages = useRefreshPages();
  const [synced, setSynced] = useState(provider.isSynced);
  const [connected, setConnected] = useState(true);
  const [unsynced, setUnsynced] = useState(0);
  // "Saving…" only when it takes a while (a slow connection): a save is usually too quick to read.
  const [slowSave, setSlowSave] = useState(false);
  const saving = unsynced > 0;
  useEffect(() => {
    if (!saving) return setSlowSave(false);
    const timer = window.setTimeout(() => setSlowSave(true), 1500);
    return () => window.clearTimeout(timer);
  }, [saving]);
  // Shown in the page's top bar: "Saved", then "Edited at 14:32".
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving) markSaved(page.id, true);
    wasSaving.current = saving;
  }, [saving, page.id]);
  useEffect(() => {
    const onUpdate = (_: Uint8Array, origin: unknown) => {
      if (origin === provider && provider.isSynced) markSaved(page.id, false);
    };
    doc.on("update", onUpdate);
    return () => doc.off("update", onUpdate);
  }, [doc, provider, page.id]);
  // Whether this device already had the page: only then can it be edited before the server answers.
  const [hasLocal, setHasLocal] = useState<boolean | null>(null);
  useEffect(() => {
    void local.whenSynced.then(() => setHasLocal(doc.getXmlFragment("default").length > 0));
  }, [local, doc]);
  const [peers, setPeers] = useState<Peer[]>([]);
  const touch = useIsTouch();
  const commentsRef = useRef(comments);
  commentsRef.current = comments;

  useEffect(() => {
    const onSynced = () => setSynced(true);
    const onStatus = ({ status }: { status: string }) => setConnected(status === "connected");
    const onAwareness = ({ states }: { states: { clientId: number; user?: { name: string; color: string } }[] }) =>
      setPeers(states.filter((s) => s.clientId !== doc.clientID && s.user).map((s) => ({ clientId: s.clientId, name: s.user!.name, color: s.user!.color })));
    const onUnsynced = ({ number }: { number: number }) => setUnsynced(number);
    provider.on("synced", onSynced);
    provider.on("status", onStatus);
    provider.on("unsyncedChanges", onUnsynced);
    provider.on("awarenessChange", onAwareness);
    return () => {
      provider.off("synced", onSynced);
      provider.off("status", onStatus);
      provider.off("unsyncedChanges", onUnsynced);
      provider.off("awarenessChange", onAwareness);
    };
  }, [provider, doc]);

  const ctx: CommandContext = useMemo(
    () => ({
      pageId: page.id,
      workspaceId: page.workspaceId,
      plugins,
      userId: user?.id ?? null,
      people: () => qc.getQueryData<UserDirectoryEntry[]>(keys.users) ?? [],
      groups: () => qc.getQueryData<GroupSummary[]>(keys.groups) ?? [],
      onPageCreated: async (pageId) => {
        await refreshPages();
        if (!pageId || !nameNewPages.current) return;
        // The link to it reaches the server before this page closes.
        for (let i = 0; i < 20 && provider.hasUnsyncedChanges; i++) await new Promise((r) => setTimeout(r, 50));
        markNewPage(pageId);
        navigateRef.current(`/page/${pageId}`);
      },
      searchRows: (query) => searchRowsToMention(qc, query),
      linkablePages: () => {
        const seen = new Map<string, PageSummary>();
        for (const [, data] of qc.getQueriesData<PageSummary[]>({ queryKey: ["pages"] })) data?.forEach((p) => seen.set(p.id, p));
        qc.getQueryData<PageSummary[]>(["shared"])?.forEach((p) => seen.set(p.id, p));
        return [...seen.values()];
      },
    }),
    [page.id, page.workspaceId, qc, refreshPages, plugins, user?.id, provider],
  );

  const editor = useEditor(
    {
      editable: canEdit,
      // Shared content the schema lacks stops the sync instead of being deleted from the page (see useContentGuard).
      enableContentCheck: !guard.lenient,
      onContentError,
      extensions: [
        ...baseExtensions({
          collaborative: true,
          plugins,
          pageId: page.id,
          navigate: (path) => navigateRef.current(path),
          missingPluginBlocks: guard.missing,
        }),
        Collaboration.configure({ document: doc }),
        CollaborationCaret.configure({ provider, user: { name: user?.name ?? "?", color: colorFor(user?.id ?? "") } }),
        createSuggestionExtension("slashCommands", "/", slashItems(ctx), t("editor.noCommand")),
        createSuggestionExtension("pageMentions", "@", mentionItems(ctx), t("editor.noPage")),
        createSuggestionExtension("blockRefs", "((", blockRefItems(ctx.pageId), t("blockRef.noneFound")),
        CommentHighlights.configure({ onOpen: (id) => commentsRef.current?.onOpen(id) }),
        SelectionPanels,
        BlockShortcuts,
        BlockSelection,
        BlockSelectionKeys,
        MoveToPage.configure({ pageId: page.id }),
        SelectionSync,
        BlockFlash,
        BlockReferenceBadges,
        EditTracking.configure({ user: user ? { id: user.id, name: user.name } : null }),
      ],
      editorProps: {
        attributes: { class: "nootion-content", "aria-label": t("editor.content") },
        // The page's header stays over the top of the content: keep the caret out from under it.
        scrollThreshold: belowPageHeader(0),
        scrollMargin: belowPageHeader(5),
        handlePaste: (view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []);
          if (!files.length || !canEdit) return false;
          void insertFiles(editorRef.current!, page.id, files);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
          if (moved || !files.length || !canEdit) return false;
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void insertFiles(editorRef.current!, page.id, files, pos);
          return true;
        },
      },
    },
    [doc, provider],
  );
  const editorRef = useMemo(() => ({ current: null as Editor | null }), []);
  editorRef.current = editor;
  // Image blocks offer "Comment" and open their threads from their badge.
  if (editor?.storage.image) {
    editor.storage.image.onComment = comments?.canComment ? (pos) => commentsRef.current && commentBlock(editor, pos, commentsRef.current) : null;
    editor.storage.image.openThread = comments ? (id) => commentsRef.current?.onOpen(id) : null;
  }

  // Offline, a page never opened on this device can't be edited: typing into an empty copy would duplicate its content
  // once merged with the server's.
  const online = useOnline();
  // The server was updated since this app was loaded: editing would delete the blocks this version doesn't know.
  // Or the page holds blocks this version doesn't know: it stays as it is, read-only.
  const outdated = useAppOutdated() || guard.unknown;
  const editable = canEdit && !outdated && (online || synced || hasLocal !== false);
  // Nothing to show yet (the server hasn't answered, and this device doesn't have the page): its lines to come.
  const waiting = !synced && hasLocal !== true && connected;
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Highlights follow the threads, and wait for the server's copy, where their passages are.
  const threads = comments?.threads;
  const active = comments?.active ?? null;
  useEffect(() => {
    if (editor && synced) setCommentHighlights(editor, { threads: threads ?? [], active });
  }, [editor, synced, threads, active]);
  useEffect(() => {
    if (active) document.querySelector(`.nootion-content [data-comment-thread="${active}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  // A link to a block ("#block-…", or "#task-3" for the fourth to-do, from "Tasks"): the page scrolls to it once the
  // server's copy is in, and shows it for a moment.
  // A block no longer in the page (moved to another since the link was made): the server says where it is now.
  const { hash } = useLocation();
  const [missingBlock, setMissingBlock] = useState<string | null>(null);
  useEffect(() => {
    const id = /^#block-([\w-]+)$/.exec(hash)?.[1];
    const task = /^#task-(\d+)$/.exec(hash)?.[1];
    // A citation of a block ("#cite-<block>-<rank>"), from the list of pages citing it.
    // In a synced block the page shows: "~<synced block>" after it, the rank being in that block's content.
    const cite = /^#cite-([\w-]+)-(\d+)(?:~([\w-]+))?$/.exec(hash);
    if (!editor || !synced || (!id && task === undefined && !cite)) return;
    if (cite?.[3]) {
      let holder: number | null = null;
      editor.state.doc.descendants((n, pos) => {
        if (holder === null && n.type.name === "syncedBlock" && n.attrs.sourceId === cite[3]) holder = pos;
        return holder === null;
      });
      if (holder === null) return;
      citeInSynced(cite[3], cite[1]!, Number(cite[2]));
      const el = editor.view.nodeDOM(holder);
      if (el instanceof HTMLElement) el.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (cite) {
      const at = citationAt(editor.state.doc, cite[1]!, Number(cite[2]));
      return at === null ? undefined : flashBlock(editor, at);
    }
    const pos = id ? findBlockById(editor.state.doc, id) : findTaskByRank(editor.state.doc, Number(task));
    if (pos !== null) return flashBlock(editor, pos);
    if (!id) return;
    let stale = false;
    api<{ pageId: string; blockId: string }>(`/blocks/${encodeURIComponent(id)}/place?page=${encodeURIComponent(page.id)}`)
      .then((place) => {
        if (stale) return;
        if (place.pageId !== page.id || place.blockId !== id) navigateRef.current(`/page/${place.pageId}#block-${place.blockId}`, { replace: true });
      })
      .catch(() => !stale && setMissingBlock(id));
    return () => {
      stale = true;
    };
  }, [editor, synced, hash, page.id]);
  // The blocks of the page cited elsewhere: a count after each, which lists the pages that cite it.
  const references = useQuery({
    queryKey: ["block-references", page.id],
    queryFn: async () => (await api<{ blocks: BlockReferences }>(`/pages/${page.id}/block-references`)).blocks,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });
  const [citing, setCiting] = useState<{ blockId: string; anchor: HTMLElement } | null>(null);
  useEffect(() => {
    if (!editor || !synced || !references.data) return;
    const counts = Object.fromEntries(Object.entries(references.data).map(([id, list]) => [id, list.length]));
    setBlockReferenceCounts(editor.view, counts);
  }, [editor, synced, references.data]);
  useEffect(() => {
    if (!editor) return;
    editor.storage.blockReferenceBadges.open = (blockId: string, anchor: HTMLElement) => setCiting({ blockId, anchor });
  }, [editor]);

  // The page's references to blocks are read again every little while, all at once (one request: blockPreviews.ts).
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void qc.invalidateQueries({ queryKey: ["block-preview"], refetchType: "active" });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [qc]);

  // Blocks just moved to another page: they can come back (the button, or undo before editing the page again).
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  useEffect(() => {
    if (!editor) return;
    const follow = () => {
      const last = moveToPageKey.getState(editor.state)?.last ?? null;
      setLastMove((was) => (was && last && was.blockIds === last.blockIds ? was : last));
    };
    editor.on("transaction", follow);
    return () => {
      editor.off("transaction", follow);
    };
  }, [editor]);
  useEffect(() => {
    if (!lastMove) return;
    const timer = window.setTimeout(() => setLastMove(null), 10000);
    return () => window.clearTimeout(timer);
  }, [lastMove]);

  useEffect(() => {
    if (!missingBlock) return;
    const timer = window.setTimeout(() => setMissingBlock(null), 6000);
    return () => window.clearTimeout(timer);
  }, [missingBlock]);

  useEffect(() => {
    if (!editor || !onEmpty) return;
    // Only once the server's copy is in: a page still loading looks empty.
    const report = () => synced && onEmpty(editor.isEmpty);
    report();
    editor.on("update", report);
    return () => {
      editor.off("update", report);
    };
  }, [editor, onEmpty, synced]);

  return (
    <div>
      <div className="mb-2 flex h-6 items-center justify-end gap-2 text-xs text-neutral-400">
        {peers.map((p) => (
          <span
            key={p.clientId}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
            style={{ background: p.color }}
            title={t("editor.presence", { name: p.name })}
          >
            {p.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
        {missingBlock && (
          <span className="text-amber-600" data-block-missing="">
            {t("block.linkNotFound")}
          </span>
        )}
        {outdated ? (
          <span className="flex items-center gap-2 text-amber-600">
            {t("editor.appOutdated")}
            <button type="button" className="rounded px-1.5 font-medium underline hover:no-underline" onClick={() => location.reload()}>
              {t("editor.reload")}
            </button>
          </span>
        ) : !connected ? (
          <span className="text-amber-600" title={hasLocal || synced ? t("editor.offlineHelp") : undefined}>
            {hasLocal || synced ? t("editor.offline") : t("editor.offlineNotSaved")}
          </span>
        ) : !synced ? (
          <span>{t("common.loading")}</span>
        ) : slowSave ? (
          <span>{t("editor.saving")}</span>
        ) : null}
      </div>
      {lastMove && editor && (
        <div
          role="status"
          data-block-moved=""
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900"
        >
          <span className="max-w-xs truncate">{lastMove.label ? t("block.movedTo", { page: lastMove.label }) : t("block.moved")}</span>
          <button
            type="button"
            data-undo-move=""
            className="font-medium text-blue-300 hover:underline dark:text-blue-700"
            onClick={() => {
              setLastMove(null);
              void undoMove(editor.view, page.id);
            }}
          >
            {t("block.undoMove")}
          </button>
        </div>
      )}
      {citing && references.data?.[citing.blockId] && (
        <BlockReferencesPopover anchor={citing.anchor} blockId={citing.blockId} citations={references.data[citing.blockId]!} onClose={() => setCiting(null)} />
      )}
      {/* On touch screens, formatting is in the bar above the keyboard, away from the system's selection menu. */}
      {editor && canEdit && !touch && (
        <FormatMenu editor={editor} pageId={page.id} onComment={comments?.canComment ? () => startComment(editor, comments) : undefined} />
      )}
      {/* People who may only comment, and phones, get a menu with just "Comment". */}
      {editor && comments?.canComment && (touch || !canEdit) && <CommentMenu editor={editor} onComment={() => startComment(editor, comments)} />}
      {editor && canEdit && touch && <MobileToolbar editor={editor} pageId={page.id} />}
      {/* Round buttons of plugins at the bottom right (the AI assistant's chat…). */}
      {editor && <PagePanels editor={editor} pageId={page.id} title={page.title} canEdit={canEdit} touch={touch} />}
      {editor && canEdit && <TableMenu editor={editor} />}
      {/* Where a link leads, on hover. */}
      {editor && !touch && <LinkPreview editor={editor} />}
      {editor && editable && !touch && (
        <BlockHandle
          editor={editor}
          pageId={page.id}
          workspaceId={page.workspaceId}
          onComment={comments?.canComment ? () => startComment(editor, comments) : undefined}
          personName={(id) => qc.getQueryData<UserDirectoryEntry[]>(keys.users)?.find((u) => u.id === id)?.name}
        />
      )}
      {editor && editable && <CalloutIconMenu editor={editor} />}
      {waiting && <SkeletonLines count={5} className="pt-1" />}
      {/* Shown once its content is there, fading in (the animation plays again when it stops being hidden). */}
      <EditorContent editor={editor} className={waiting ? "hidden" : "nt-fade"} />
    </div>
  );
}

function startComment(editor: Editor, comments: EditorComments) {
  const draft = selectionAnchor(editor);
  if (draft) comments.onComment(draft);
}

/** A comment on a whole block without text (an image): the block is picked, and named in the comment. */
function commentBlock(editor: Editor, pos: number, comments: EditorComments) {
  editor.chain().setNodeSelection(pos).run();
  const draft = selectionAnchor(editor);
  if (!draft) return;
  const caption = String(editor.state.doc.nodeAt(pos)?.attrs.caption ?? "").trim();
  comments.onComment({ ...draft, quote: caption ? `${t("image.quote")} · ${caption}` : t("image.quote") });
}

const bubbleShown = ({ editor: e, from, to }: { editor: Editor; from: number; to: number }) =>
  from !== to &&
  !(e.state.selection instanceof NodeSelection) &&
  !blockRange(e.state.selection) &&
  !e.isActive("image") &&
  !e.isActive("fileAttachment") &&
  !e.isActive("pageLink");

function CommentMenu({ editor, onComment }: { editor: Editor; onComment: () => void }) {
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={bubbleShown}
      className="nt-pop-up flex items-center rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      <button
        className="flex items-center gap-1.5 rounded px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
        onClick={onComment}
        data-comment-button
      >
        <MessageSquarePlus size={15} /> {t("comments.comment")}
      </button>
    </BubbleMenu>
  );
}

function FormatMenu({ editor, pageId, onComment }: { editor: Editor; pageId: string; onComment?: () => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
    }),
  });
  const btn = (active: boolean) => `rounded p-1.5 ${active ? "bg-neutral-200 dark:bg-neutral-700" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`;
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={bubbleShown}
      className="nt-pop-up flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      <button className={btn(state.bold)} onClick={() => editor.chain().focus().toggleBold().run()} title={t("editor.bold")}>
        <Bold size={15} />
      </button>
      <button className={btn(state.italic)} onClick={() => editor.chain().focus().toggleItalic().run()} title={t("editor.italic")}>
        <Italic size={15} />
      </button>
      <button className={btn(state.underline)} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t("editor.underline")}>
        <Underline size={15} />
      </button>
      <button className={btn(state.strike)} onClick={() => editor.chain().focus().toggleStrike().run()} title={t("editor.strike")}>
        <Strikethrough size={15} />
      </button>
      <button className={btn(state.code)} onClick={() => editor.chain().focus().toggleCode().run()} title={t("editor.code")}>
        <Code size={15} />
      </button>
      <TextColorButton editor={editor} />
      <button
        className={btn(state.link)}
        title={t("editor.link")}
        onClick={() => {
          if (state.link) return editor.chain().focus().unsetLink().run();
          const href = typedLinkAddress(prompt(t("editor.linkPrompt")) ?? "");
          if (href) editor.chain().focus().setLink({ href }).run();
        }}
      >
        <LinkIcon size={15} />
      </button>
      {onComment && (
        <>
          <span className="mx-0.5 h-5 w-px bg-neutral-200 dark:bg-neutral-700" />
          <button
            className="flex items-center gap-1 rounded px-1.5 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
            onClick={onComment}
            title={t("comments.comment")}
            data-comment-button
          >
            <MessageSquarePlus size={15} />
          </button>
        </>
      )}
      {/* Entries that plugins add (the AI assistant…). */}
      <PluginSelectionButtons editor={editor} pageId={pageId} />
    </BubbleMenu>
  );
}

function TableMenu({ editor }: { editor: Editor }) {
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e.isActive("table") });
  if (!inTable) return null;
  const b = "rounded px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800";
  return (
    <div className="sticky top-[var(--page-header-h,0px)] z-10 mb-2 flex flex-wrap gap-1 rounded-lg border border-neutral-200 bg-white p-1 text-xs shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
      <button className={b} onClick={() => editor.chain().focus().addRowAfter().run()}>
        + {t("editor.row")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().addColumnAfter().run()}>
        + {t("editor.column")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().deleteRow().run()}>
        − {t("editor.row")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().deleteColumn().run()}>
        − {t("editor.column")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
        {t("editor.header")}
      </button>
      <button className={`${b} text-red-600`} onClick={() => editor.chain().focus().deleteTable().run()}>
        {t("editor.deleteTable")}
      </button>
    </div>
  );
}
