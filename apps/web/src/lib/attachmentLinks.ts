import { api } from "./api";
import { openPdfViewer } from "../pdf/open";
import { openImageViewer } from "../editor/imageViewer";

/** The images the server shows in the page (the others are only downloaded). */
const VIEWABLE_IMAGES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

type AttachmentInfo = { id: string; filename: string; mimeType: string; url: string };

/**
 * Opens an attachment from a link the way its block would: a PDF in the viewer of the page, an image in the image
 * viewer, anything else downloaded. Everything stays in the app's window, so the page being read stays in the
 * history and the desktop app keeps its session (the system browser would have none).
 */
export async function openAttachmentLink(id: string, label: string) {
  const info = await api<{ attachment: AttachmentInfo }>(`/attachments/${id}/info`)
    .then((r) => r.attachment)
    .catch(() => null);
  const url = `/api/attachments/${id}`;
  if (info?.mimeType === "application/pdf" && openPdfViewer({ attachmentId: id })) return;
  if (info && VIEWABLE_IMAGES.has(info.mimeType)) return openImageViewer([{ src: url, alt: label || info.filename }]);
  download(`${url}?download`, info?.filename ?? "");
}

function download(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}
