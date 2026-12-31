import { createContext, useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "@nootion/shared";
import { useKeyboardInset } from "../lib/mobile";

const SheetContext = createContext(false);

/**
 * Whether the picker is shown in a bottom sheet (a phone) rather than in a popover anchored to its cell: then it opens
 * without the keyboard, with larger rows, and its list takes the height of the sheet.
 */
export const useInSheet = () => useContext(SheetContext);

/**
 * A full-width panel that comes up from the bottom of a phone's screen, over a dimmed page, for a cell's options.
 * Closes with Done, a tap on the page above it, or Escape. It stays above the on-screen keyboard once a search is typed.
 */
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const keyboard = useKeyboardInset();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    // Taps inside go no further than the sheet: through the portal, React would pass them on to the cell, which reopens.
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
      <div aria-hidden onClick={onClose} className="nt-backdrop fixed inset-0 z-50 touch-none bg-black/30" />
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        style={{ bottom: keyboard, maxHeight: `calc(100dvh - ${keyboard}px - 48px)` }}
        className="nt-sheet fixed inset-x-0 z-50 flex flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] text-base shadow-2xl dark:bg-neutral-900"
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-2">
          <h2 className="truncate text-sm font-medium text-neutral-500">{title}</h2>
          <button type="button" onClick={onClose} className="-mr-2 shrink-0 rounded px-3 py-2 font-medium text-[#2383e2]">
            {t("common.done")}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
          <SheetContext.Provider value>{children}</SheetContext.Provider>
        </div>
      </div>
    </div>,
    document.body,
  );
}
