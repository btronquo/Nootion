import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreatePdfHighlightInput, PdfDocumentInfo, PdfHighlight, PdfHighlightColor } from "@nootion/shared";
import { api } from "../lib/api";

export const pdfKey = (attachmentId: string) => ["pdf", attachmentId] as const;

/** An attached PDF and its highlights, refreshed now and then to see the others'. */
export function usePdf(attachmentId: string | null, enabled = true) {
  return useQuery({
    queryKey: pdfKey(attachmentId ?? ""),
    queryFn: async () => (await api<{ pdf: PdfDocumentInfo }>(`/attachments/${attachmentId}/pdf`)).pdf,
    enabled: enabled && !!attachmentId,
    refetchInterval: 30_000,
    retry: false,
  });
}

/** Adds, changes and removes highlights, keeping the file's list up to date. */
export function usePdfHighlights(attachmentId: string) {
  const qc = useQueryClient();
  const set = (change: (list: PdfHighlight[]) => PdfHighlight[]) =>
    qc.setQueryData<PdfDocumentInfo>(pdfKey(attachmentId), (old) => (old ? { ...old, highlights: change(old.highlights) } : old));
  return {
    add: async (input: CreatePdfHighlightInput) => {
      const { highlight } = await api<{ highlight: PdfHighlight }>(`/attachments/${attachmentId}/highlights`, { method: "POST", body: input });
      set((list) => [...list, highlight].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)));
      return highlight;
    },
    recolor: async (id: string, color: PdfHighlightColor) => {
      const { highlight } = await api<{ highlight: PdfHighlight }>(`/pdf-highlights/${id}`, { method: "PATCH", body: { color } });
      set((list) => list.map((h) => (h.id === id ? highlight : h)));
    },
    remove: async (id: string) => {
      await api(`/pdf-highlights/${id}`, { method: "DELETE" });
      set((list) => list.filter((h) => h.id !== id));
    },
    /** The thread a highlight just started. */
    linked: (id: string, threadId: string) => set((list) => list.map((h) => (h.id === id ? { ...h, threadId } : h))),
    refresh: () => qc.invalidateQueries({ queryKey: pdfKey(attachmentId) }),
  };
}
