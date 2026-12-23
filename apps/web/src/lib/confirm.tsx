import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { t } from "@nootion/shared";
import { Button, useClosing } from "../components/ui";
import { useCloseOnBack } from "./backClose";

/**
 * Asks the user to confirm, in a dialog of the app's own. Resolves true on "Confirm", false on Cancel,
 * Escape or a click beside it.
 *
 * Instead of window.confirm(): the macOS desktop app (WKWebView) shows no native dialog at all,
 * window.confirm() there returns false at once and the action never happens.
 */
export function askConfirm(message: string, options: { confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    let answered = false;
    const answer = (ok: boolean) => {
      if (answered) return;
      answered = true;
      resolve(ok);
    };
    const remove = () => {
      root.unmount();
      host.remove();
    };
    root.render(<ConfirmDialog message={message} {...options} onAnswer={answer} onClosed={remove} />);
  });
}

function ConfirmDialog({
  message,
  confirmLabel = t("common.confirm"),
  danger,
  onAnswer,
  onClosed,
}: {
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onAnswer: (ok: boolean) => void;
  onClosed: () => void;
}) {
  const { closing, close } = useClosing(onClosed);
  const ok = useRef<HTMLButtonElement>(null);
  const reply = (yes: boolean) => {
    onAnswer(yes);
    close();
  };
  const replyRef = useRef(reply);
  replyRef.current = reply;
  useCloseOnBack(() => reply(false));

  useEffect(() => {
    // The confirm button has the focus: Enter confirms, as with the browser's own dialog.
    ok.current?.focus();
    // Escape cancels this dialog only, not the menu or the dialog it was opened from.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      replyRef.current(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div
      className="nt-backdrop fixed inset-0 z-[60] flex items-start justify-center bg-black/30 p-4 pt-[20vh]"
      data-closing={closing || undefined}
      // A click here is not "outside" for the menu it was opened from: that menu stays until the answer.
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) reply(false);
      }}
      data-confirm-dialog
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-describedby="nt-confirm-message"
        className="nt-dialog w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 text-sm shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
      >
        <p id="nt-confirm-message" className="whitespace-pre-line text-neutral-800 dark:text-neutral-200">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => reply(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            ref={ok}
            type="button"
            className={danger ? "bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:text-white dark:hover:bg-red-700" : ""}
            onClick={() => reply(true)}
            data-confirm
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
