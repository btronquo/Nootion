import { useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/core";
import { libraryIconName, t } from "@nootion/shared";
import { IconPanel, remember } from "../components/IconPicker";
import { CALLOUT_ICON_BOX, CALLOUT_ICON_EVENT, type CalloutIconRequest } from "./nodes";

/** Asks for the icon picker of the callout at `pos` (from its block menu, for one that shows no icon). */
export function openCalloutIcon(editor: Editor, pos: number) {
  const el = editor.view.nodeDOM(pos);
  if (!(el instanceof HTMLElement)) return;
  const box = el.getBoundingClientRect();
  const detail: CalloutIconRequest = {
    pos,
    rect: new DOMRect(box.left + CALLOUT_ICON_BOX.left, box.top + CALLOUT_ICON_BOX.top, CALLOUT_ICON_BOX.size, CALLOUT_ICON_BOX.size),
  };
  editor.view.dom.dispatchEvent(new CustomEvent(CALLOUT_ICON_EVENT, { detail, bubbles: true }));
}

/** The icon picker of callouts, opened by a click on a callout's icon: an emoji, an uploaded image, a built-in icon or none. */
export function CalloutIconMenu({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState<CalloutIconRequest | null>(null);

  useEffect(() => {
    const dom = editor.view.dom;
    const listener = (e: Event) => setOpen((e as CustomEvent<CalloutIconRequest>).detail);
    dom.addEventListener(CALLOUT_ICON_EVENT, listener);
    return () => dom.removeEventListener(CALLOUT_ICON_EVENT, listener);
  }, [editor]);

  // The page changed under the picker (someone else's edit): it no longer points at the callout.
  useEffect(() => {
    if (!open) return;
    const check = () => editor.state.doc.nodeAt(open.pos)?.type.name !== "callout" && setOpen(null);
    editor.on("update", check);
    return () => {
      editor.off("update", check);
    };
  }, [editor, open]);

  // Follows the callout's icon as the page scrolls.
  const anchor = useMemo(() => {
    if (!open) return null;
    const { pos, rect } = open;
    const offset = (() => {
      const el = editor.view.nodeDOM(pos);
      return el instanceof HTMLElement ? { x: rect.left - el.getBoundingClientRect().left, y: rect.top - el.getBoundingClientRect().top } : null;
    })();
    const getBoundingClientRect = () => {
      const el = editor.view.nodeDOM(pos);
      if (!(el instanceof HTMLElement) || !offset) return rect;
      const box = el.getBoundingClientRect();
      return new DOMRect(box.left + offset.x, box.top + offset.y, rect.width, rect.height);
    };
    return { getBoundingClientRect, contains: () => false } as unknown as HTMLElement;
  }, [editor, open]);

  if (!open || !anchor) return null;
  const current = String(editor.state.doc.nodeAt(open.pos)?.attrs.emoji ?? "");
  return (
    <IconPanel
      anchor={anchor}
      hasIcon={current !== ""}
      library
      removeLabel={t("icon.noIcon")}
      onClose={() => setOpen(null)}
      onPick={(icon) => {
        // Library icons can't be page icons: they stay out of the recent ones that the page picker shows too.
        if (icon && !libraryIconName(icon)) remember(icon);
        editor
          .chain()
          .focus(undefined, { scrollIntoView: false })
          .setCalloutIcon(open.pos, icon ?? "")
          .run();
        setOpen(null);
      }}
    />
  );
}
