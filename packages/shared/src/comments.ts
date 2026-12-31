import { z } from "zod";
import type { PdfHighlightRef } from "./pdf.js";

/**
 * Comments on pages. A thread is about a passage of the page (its anchor, two Yjs relative positions that follow the
 * text as it is edited) or about the whole page. A comment's body is plain text where `<@userId>` mentions someone.
 */
export interface CommentInfo {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  body: string;
  /** Written by an app or AI agent with the author's token: the token's name. */
  agent: string | null;
  createdAt: string;
  editedAt: string | null;
}

export interface CommentThread {
  id: string;
  pageId: string;
  /** Where the passage starts and ends, as encoded Yjs relative positions (base64). Null for the whole page. */
  anchor: { start: string; end: string } | null;
  /** The passage as it was when the thread started. */
  quote: string;
  /** The thread was started from a highlight in an attached PDF. */
  pdf?: PdfHighlightRef | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  /** Resolved by an app or AI agent with a token: the token's name. */
  resolvedByAgent: string | null;
  comments: CommentInfo[];
}

/** A mention or a reply that concerns the user. */
export interface CommentNotification {
  id: string;
  /** A mention or a reply in comments, or a mention in the page itself. */
  kind: "mention" | "reply" | "page_mention";
  pageId: string;
  pageTitle: string;
  pageIcon: string | null;
  /** Null for a mention in the page. */
  threadId: string | null;
  actorName: string;
  /** The comment's text, mentions written as names. */
  excerpt: string;
  createdAt: string;
  read: boolean;
}

const body = z.string().trim().min(1).max(10_000);
const position = z.string().min(1).max(2000);

export const createThreadInput = z.object({
  body,
  anchor: z.object({ start: position, end: position }).nullable().default(null),
  quote: z.string().max(1000).default(""),
  /** A highlight in a PDF attached to the page, which the thread is about (its quote is the highlighted words). */
  pdfHighlight: z.string().min(1).max(64).optional(),
});
export const commentBodyInput = z.object({ body });
export const resolveThreadInput = z.object({ resolved: z.boolean() });

const MENTION = /<@([A-Za-z0-9-]{1,64})>/g;

/** The ids of the people a comment mentions. */
export function commentMentions(text: string): string[] {
  return [...new Set([...text.matchAll(MENTION)].map((m) => m[1]!))];
}

/** A comment's text with mentions written as "@Name". */
export function commentPlainText(text: string, nameOf: (userId: string) => string | undefined): string {
  return text.replace(MENTION, (_, id: string) => `@${nameOf(id) ?? "?"}`);
}
