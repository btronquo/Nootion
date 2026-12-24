import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { usePage } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";

export function PageLinkView({ node }: NodeViewProps) {
  const pageId = node.attrs.pageId as string | null;
  const page = usePage(pageId ?? "");
  if (!pageId || page.isError) {
    return (
      <NodeViewWrapper as="span" className="page-link page-link-private" contentEditable={false}>
        🔒 Page inaccessible
      </NodeViewWrapper>
    );
  }
  const title = page.data ? pageTitle(page.data.title) : pageTitle(String(node.attrs.title ?? ""));
  // The same parts as the HTML of nodes.ts (icon, space, title), so that only the title is underlined.
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      <Link to={`/page/${pageId}`} className="page-link" data-page-link={pageId}>
        <span className="page-link-icon">{pageIcon(page.data?.icon) ?? <FileText strokeWidth={1.75} aria-hidden />}</span>{" "}
        <span className="page-link-title">{title}</span>
      </Link>
    </NodeViewWrapper>
  );
}
