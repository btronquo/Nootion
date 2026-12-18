import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { renamedFilename, t, type PdfDocumentInfo } from "@nootion/shared";
import { api } from "../lib/api";
import { pdfKey } from "./queries";

/** Renames an attached file on the server; the viewer's copy of the file follows. Returns the name it took. */
export function useRenameFile(attachmentId: string) {
  const qc = useQueryClient();
  return async (filename: string) => {
    const { attachment } = await api<{ attachment: { filename: string } }>(`/attachments/${attachmentId}`, { method: "PATCH", body: { filename } });
    qc.setQueryData<PdfDocumentInfo>(pdfKey(attachmentId), (old) => (old ? { ...old, filename: attachment.filename } : old));
    return attachment.filename;
  };
}

/**
 * The name of a file, being edited in place of its title: Enter (or leaving the field) saves, Escape cancels. A name
 * that is empty or only spaces can't be saved; the extension stays and is added back when left out.
 */
export function FileNameInput({
  attachmentId,
  name,
  onDone,
  onRenamed,
  className = "",
}: {
  attachmentId: string;
  name: string;
  onDone: () => void;
  onRenamed?: (filename: string) => void;
  className?: string;
}) {
  const rename = useRenameFile(attachmentId);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    // The name without its extension is selected, ready to be typed over.
    const dot = name.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : name.length);
  }, [name]);

  const finish = () => {
    done.current = true;
    onDone();
  };
  const save = async () => {
    if (done.current || saving) return;
    const next = renamedFilename(name, value);
    if (!next) return setError(t("error.fileNameRequired"));
    if (next === name) return finish();
    setSaving(true);
    try {
      const filename = await rename(value);
      onRenamed?.(filename);
      finish();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <span className={`flex min-w-0 flex-1 flex-col ${className}`}>
      <input
        ref={input}
        value={value}
        disabled={saving}
        maxLength={255}
        aria-label={t("pdf.fileName")}
        aria-invalid={!!error}
        data-file-rename
        className={`min-w-0 rounded border bg-white px-1.5 py-0.5 text-sm font-medium outline-none dark:bg-neutral-900 ${
          error ? "border-red-400 ring-2 ring-red-200 dark:ring-red-900" : "border-blue-400 ring-2 ring-blue-200 dark:ring-blue-900"
        }`}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            void save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            finish();
          }
        }}
        onBlur={() => {
          // Leaving a name that can't be saved gives the old one back.
          if (!renamedFilename(name, value)) return finish();
          void save();
        }}
      />
      {error && (
        <span className="mt-0.5 truncate text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
