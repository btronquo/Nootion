import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { t, type Backlink } from "@nootion/shared";
import { Popover } from "../database/Popover";
import { pageTitle } from "../lib/tree";
import { PageGlyph } from "../lib/icons";

/** The pages that cite a block of the page, from its count (blockReferences.ts). */
export function BlockReferencesPopover({ anchor, pages, onClose }: { anchor: HTMLElement; pages: Backlink[]; onClose: () => void }) {
  return createPortal(
    <Popover anchor={anchor} onClose={onClose} width={320}>
      <div className="p-1" data-block-refs-list>
        <p className="px-2 py-1 text-xs font-medium text-neutral-500">{t("blockRef.citedIn", { count: pages.length })}</p>
        {pages.map((p) => (
          <Link key={p.id} to={`/page/${p.id}`} onClick={onClose} className="block rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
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
