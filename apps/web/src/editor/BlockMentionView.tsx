import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { t, type MessageKey } from "@nootion/shared";
import { loadBlockPreview } from "./blockPreviews";
import { pageTitle } from "../lib/tree";

/** Kinds of blocks without text, named instead. */
const NAMED: Record<string, MessageKey> = {
  image: "blockRef.kind.image",
  databaseBlock: "blockRef.kind.database",
  video: "blockRef.kind.video",
  audio: "blockRef.kind.audio",
  fileAttachment: "blockRef.kind.file",
  drawing: "blockRef.kind.drawing",
  table: "blockRef.kind.table",
};

export const blockPreviewKey = (blockId: string, pageId: string | null) => ["block-preview", blockId, pageId] as const;

/**
 * A reference to a block: the start of its text, as it is now (read again every little while, and on coming back to
 * the tab), and its page on hover. A click opens the page and shows the block. Someone who can't read the block, or
 * a block deleted, sees "Block not found" and nothing else.
 */
export function BlockMentionView({ node, selected }: NodeViewProps) {
  const blockId = node.attrs.target as string | null;
  const pageId = node.attrs.pageId as string | null;
  const preview = useQuery({
    queryKey: blockPreviewKey(blockId ?? "", pageId),
    // Asked with the page's other references, in one request (see blockPreviews.ts); read again with them every little
    // while (the page's editor says when: see refreshBlockPreviews).
    queryFn: () => loadBlockPreview(blockId!, pageId),
    enabled: !!blockId,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const ring = selected ? " ring-2 ring-blue-500/50" : "";
  if (!blockId || preview.isError) {
    return (
      <NodeViewWrapper as="span" className={`block-mention block-mention-missing${ring}`} contentEditable={false} data-block-ref={blockId ?? ""}>
        ↗ {t("blockRef.notFound")}
      </NodeViewWrapper>
    );
  }
  const b = preview.data;
  const label = !b ? "…" : b.text || (NAMED[b.type] ? t(NAMED[b.type]!) : t("blockRef.label"));
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      <Link
        to={b ? `/page/${b.pageId}#block-${b.blockId}` : `/page/${pageId}#block-${blockId}`}
        className={`block-mention${ring}`}
        data-block-ref={blockId}
        title={b ? t("blockRef.in", { page: pageTitle(b.pageTitle) }) : undefined}
      >
        <span className="block-mention-arrow" aria-hidden>
          ↗
        </span>
        <span className="block-mention-text">{label}</span>
      </Link>
    </NodeViewWrapper>
  );
}
