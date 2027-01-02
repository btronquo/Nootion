import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { t, type BlockCitation } from "@nootion/shared";
import { Popover } from "../database/Popover";
import { pageTitle } from "../lib/tree";
import { PageGlyph } from "../lib/icons";

/** Every citation of a block of the page, from its count (blockReferences.ts): a click goes to the line that cites it. */
export function BlockReferencesPopover({
  anchor,
  blockId,
  citations,
  onClose,
}: {
  anchor: HTMLElement;
  blockId: string;
  citations: BlockCitation[];
  onClose: () => void;
}) {
  return createPortal(
    <Popover anchor={anchor} onClose={onClose} width={320}>
      <div className="p-1" data-block-refs-list>
        <p className="px-2 py-1 text-xs font-medium text-neutral-500">{t("blockRef.citations", { count: citations.length })}</p>
        {citations.map((p, i) => (
          <Link
            key={`${p.id}-${p.synced ?? ""}-${p.index ?? i}`}
            to={`/page/${p.id}${p.index === null ? "" : `#cite-${blockId}-${p.index}${p.synced ? `~${p.synced}` : ""}`}`}
            onClick={onClose}
            className="block rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <span className="w-5 shrink-0 text-center">
                <PageGlyph icon={p.icon} kind={p.kind} size={16} fallback="📄" />
              </span>
              <span className="truncate">{pageTitle(p.title)}</span>
            </span>
            {p.excerpt && <span className="ml-7 block truncate text-xs text-neutral-500">{p.excerpt}</span>}
          </Link>
        ))}
      </div>
    </Popover>,
    document.body,
  );
}
