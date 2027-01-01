import { randomUUID } from "node:crypto";
import type { ProseMirrorNode } from "../collab.js";
import type { NotionBlock, NotionFile, RichText } from "./api.js";
import { isPlayableAudio, OPTION_COLORS, videoSource } from "@nootion/shared";

/** A Notion block with its children already loaded. */
export type BlockTree = NotionBlock & { children?: BlockTree[] };

export interface ConvertContext {
  /** The Nootion page an imported Notion page or database became, or null when it isn't part of the import. */
  pageFor: (notionId: string) => { id: string; title: string; inline?: boolean } | null;
  /** Stores a file hosted by Notion as an attachment of the page being converted; null when it couldn't be downloaded. */
  saveFile: (url: string, name: string) => Promise<{ url: string; name: string; size: number; mimeType: string } | null>;
  /** Notes what couldn't be imported as it was, for the import report: in which block, and what (a file's name, a block's kind…). */
  note: (what: string, detail?: { blockId?: string; info?: string }) => void;
  /**
   * A synced block: `originalId` is the Notion id of its original (the block itself for an original), `content` what it
   * shows. Gives the id of the Nootion synced block to show, or null to keep its content as ordinary blocks.
   */
  synced?: (originalId: string, original: boolean, content: ProseMirrorNode[]) => Promise<string | null>;
}

type Mark = { type: string; attrs?: Record<string, unknown> };

const text = (s: string, marks: Mark[] = []): ProseMirrorNode => (marks.length ? { type: "text", text: s, marks } : { type: "text", text: s });
const paragraph = (content: ProseMirrorNode[] = []): ProseMirrorNode => (content.length ? { type: "paragraph", content } : { type: "paragraph" });

/** A block with the blocks indented under it: one nested block, the block first (see the editor's nestedBlock). */
const nest = (block: ProseMirrorNode, children: ProseMirrorNode[]): ProseMirrorNode[] =>
  children.length ? [{ type: "nestedBlock", content: [block, ...children] }] : [block];

/** Notion's rich text as inline nodes: marks, links, and mentions of pages turned into links to the imported pages. */
export function richText(items: RichText[] | undefined, ctx: Pick<ConvertContext, "pageFor" | "note">): ProseMirrorNode[] {
  const out: ProseMirrorNode[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    const a = item.annotations ?? { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" };
    const marks: Mark[] = [];
    if (a.bold) marks.push({ type: "bold" });
    if (a.italic) marks.push({ type: "italic" });
    if (a.strikethrough) marks.push({ type: "strike" });
    if (a.underline) marks.push({ type: "underline" });
    if (a.code) marks.push({ type: "code" });
    // Notion's text colors ("red") and highlights ("red_background") are the nine colors Nootion has.
    const color = /^([a-z]+?)(_background)?$/.exec(a.color ?? "");
    if (color && (OPTION_COLORS as readonly string[]).includes(color[1]!))
      marks.push({ type: color[2] ? "highlight" : "textColor", attrs: { color: color[1] } });
    const href = item.type === "text" ? item.text?.link?.url : item.href;
    if (item.type === "mention" && (item.mention?.type === "page" || item.mention?.type === "database")) {
      const id = item.mention.page?.id ?? item.mention.database?.id ?? "";
      const target = ctx.pageFor(id);
      if (target) {
        out.push({ type: "pageLink", attrs: { pageId: target.id, title: target.title || item.plain_text } });
        continue;
      }
    }
    // A single date becomes a date of the text, as written: its day, and its time if it has one.
    const date = item.type === "mention" && item.mention?.type === "date" && !item.mention.date?.end ? item.mention.date?.start : null;
    const m = date?.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
    if (m) {
      out.push({ type: "dateMention", attrs: { id: randomUUID(), date: m[2] ? `${m[1]}T${m[2]}` : m[1], reminder: null, remindAt: null, remindUser: null } });
      continue;
    }
    if (item.type === "equation") {
      const latex = item.equation?.expression ?? item.plain_text ?? "";
      if (latex.trim()) out.push({ type: "mathInline", attrs: { latex } });
      continue;
    }
    // Notion's own links to its pages point to the imported page.
    const internal = href && /^\/[0-9a-f]{32}(\?|#|$)/.test(href) ? ctx.pageFor(href.slice(1, 33)) : null;
    if (internal) {
      out.push({ type: "pageLink", attrs: { pageId: internal.id, title: internal.title || item.plain_text } });
      continue;
    }
    if (href && /^(https?:|mailto:)/i.test(href))
      marks.push({ type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", class: null } });
    // Line breaks inside a block become hard breaks.
    item.plain_text.split("\n").forEach((part, i) => {
      if (i > 0) out.push({ type: "hardBreak" });
      if (part) out.push(text(part, marks));
    });
  }
  return out;
}

/** Plain text of rich text (database cells, titles). */
export const plainText = (items: RichText[] | undefined) => (Array.isArray(items) ? items.map((i) => i.plain_text ?? "").join("") : "");

const fileUrl = (f: NotionFile | undefined) => (f?.type === "file" ? f.file?.url : f?.external?.url) ?? "";

/** Name of a file from its address, without Notion's query string. */
export function fileName(url: string, fallback = "file"): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    return name || fallback;
  } catch {
    return fallback;
  }
}

/** Converts a page's blocks to the editor's document. */
export async function blocksToDoc(blocks: BlockTree[], ctx: ConvertContext): Promise<ProseMirrorNode> {
  const content = await convertBlocks(blocks, ctx);
  return { type: "doc", content: content.length ? content : [paragraph()] };
}

async function convertBlocks(blocks: BlockTree[], ctx: ConvertContext): Promise<ProseMirrorNode[]> {
  const out: ProseMirrorNode[] = [];
  for (const block of blocks) {
    if (block.archived || block.in_trash) continue;
    const nodes = await convertBlock(block, ctx);
    for (const node of nodes) {
      // Consecutive list items of the same kind make one list.
      const last = out[out.length - 1];
      if (last && LISTS.has(node.type) && last.type === node.type) last.content!.push(...node.content!);
      else out.push(node);
    }
  }
  return out;
}

const LISTS = new Set(["bulletList", "orderedList", "taskList"]);

/** Toggle block: its summary holds plain text only (links to pages keep their title). */
function toggle(summary: ProseMirrorNode[], content: ProseMirrorNode[], level?: number): ProseMirrorNode {
  const texts = summary.flatMap((n): ProseMirrorNode[] =>
    n.type === "text" ? [n] : n.attrs?.title ? [{ type: "text", text: String(n.attrs.title), ...(n.marks ? { marks: n.marks } : {}) }] : [],
  );
  return {
    type: "details",
    ...(level ? { attrs: { level } } : {}),
    content: [
      { type: "detailsSummary", ...(texts.length ? { content: texts } : {}) },
      { type: "detailsContent", content: content.length ? content : [paragraph()] },
    ],
  };
}

async function convertBlock(block: BlockTree, ctx: ConvertContext): Promise<ProseMirrorNode[]> {
  const data = (block[block.type] ?? {}) as { rich_text?: RichText[]; color?: string; [key: string]: unknown };
  const inline = () => richText(data.rich_text, ctx);
  const note = (what: string, info?: string) => ctx.note(what, { blockId: block.id, ...(info ? { info } : {}) });
  const children = () => convertBlocks(block.children ?? [], ctx);

  switch (block.type) {
    case "paragraph":
      // Blocks indented under the paragraph stay under it.
      return nest(paragraph(inline()), await children());
    case "heading_1":
    case "heading_2":
    case "heading_3":
    case "heading_4": {
      const level = Number(block.type.slice(-1));
      const heading: ProseMirrorNode = { type: "heading", attrs: { level }, ...(inline().length ? { content: inline() } : {}) };
      if (data.is_toggleable) return [toggle(inline(), await children(), level)];
      return nest(heading, await children());
    }
    case "bulleted_list_item":
    case "numbered_list_item": {
      const item: ProseMirrorNode = { type: "listItem", content: [paragraph(inline()), ...(await children())] };
      return [{ type: block.type === "bulleted_list_item" ? "bulletList" : "orderedList", content: [item] }];
    }
    case "to_do": {
      const item: ProseMirrorNode = { type: "taskItem", attrs: { checked: !!data.checked }, content: [paragraph(inline()), ...(await children())] };
      return [{ type: "taskList", content: [item] }];
    }
    case "toggle":
      return [toggle(inline(), await children())];
    case "quote": {
      return [{ type: "blockquote", content: [paragraph(inline()), ...(await children())] }];
    }
    case "callout": {
      const icon = data.icon as { type: string; emoji?: string } | null | undefined;
      // A callout without an icon stays without one; an image icon becomes the default emoji.
      const emoji = !icon ? "" : icon.type === "emoji" && icon.emoji ? icon.emoji : "💡";
      // Its first line is its own text, left out when empty and followed by other blocks (Notion's callouts used as boxes).
      const own = inline();
      const nested = await children();
      const content = own.length || !nested.length ? [paragraph(own), ...nested] : nested;
      return [{ type: "callout", attrs: { emoji }, content }];
    }
    case "code": {
      const code = plainText(data.rich_text);
      // "Plain text" stays plain: a block without a language gets one guessed by the editor.
      const language = typeof data.language === "string" && data.language ? (data.language === "plain text" ? "plaintext" : data.language) : null;
      return [{ type: "codeBlock", attrs: { language }, ...(code ? { content: [text(code)] } : {}) }];
    }
    case "equation": {
      const latex = String(data.expression ?? "");
      return latex.trim() ? [{ type: "mathBlock", attrs: { latex } }] : [];
    }
    case "divider":
      return [{ type: "horizontalRule" }];
    case "image": {
      const file = data as unknown as NotionFile & { caption?: RichText[] };
      const url = fileUrl(file);
      const caption = plainText(file.caption);
      if (file.type === "file") {
        const saved = await ctx.saveFile(url, fileName(url, "image"));
        if (!saved) {
          note("fileMissing", fileName(url, "image"));
          return [];
        }
        return [{ type: "image", attrs: { src: saved.url, alt: caption || null, caption: caption || null } }];
      }
      return url ? [{ type: "image", attrs: { src: url, alt: caption || null, caption: caption || null } }] : [];
    }
    case "video": {
      // In a video block: a file of the export, or a video site's link (YouTube…).
      const file = data as unknown as NotionFile & { name?: string; caption?: RichText[] };
      const url = fileUrl(file);
      if (file.type === "file") {
        const saved = await ctx.saveFile(url, file.name || fileName(url, "video"));
        if (!saved) {
          note("fileMissing", file.name || fileName(url, "video"));
          return [];
        }
        return [/^video\/(mp4|webm)$/.test(saved.mimeType) ? { type: "video", attrs: { src: saved.url } } : { type: "fileAttachment", attrs: saved }];
      }
      if (videoSource(url, "localhost")) return [{ type: "video", attrs: { src: url } }];
      return url
        ? [
            paragraph([
              text(file.name || plainText(file.caption) || url, [
                { type: "link", attrs: { href: url, target: "_blank", rel: "noopener noreferrer nofollow", class: null } },
              ]),
            ]),
          ]
        : [];
    }
    case "file":
    case "pdf":
    case "audio": {
      const file = data as unknown as NotionFile & { name?: string; caption?: RichText[] };
      const url = fileUrl(file);
      if (file.type === "file") {
        const saved = await ctx.saveFile(url, file.name || fileName(url));
        if (!saved) {
          note("fileMissing", file.name || fileName(url));
          return [];
        }
        // A sound plays in an audio block; a format browsers can't play stays a file to download.
        if (block.type === "audio" && isPlayableAudio(saved.mimeType, saved.name)) return [{ type: "audio", attrs: { src: saved.url, name: saved.name } }];
        return [{ type: "fileAttachment", attrs: saved }];
      }
      // Files hosted elsewhere (YouTube…) stay links.
      return url
        ? [
            paragraph([
              text(file.name || plainText(file.caption) || url, [
                { type: "link", attrs: { href: url, target: "_blank", rel: "noopener noreferrer nofollow", class: null } },
              ]),
            ]),
          ]
        : [];
    }
    case "bookmark":
    case "embed":
    case "link_preview": {
      const url = String(data.url ?? "");
      if (!url) return [];
      const caption = plainText(data.caption as RichText[] | undefined);
      return [paragraph([text(caption || url, [{ type: "link", attrs: { href: url, target: "_blank", rel: "noopener noreferrer nofollow", class: null } }])])];
    }
    case "table": {
      const hasHeader = !!data.has_column_header;
      const rows = (block.children ?? []).filter((r) => r.type === "table_row");
      if (!rows.length) return [];
      if (data.has_row_header) note("tableRowHeader");
      return [
        {
          type: "table",
          content: rows.map((row, i) => ({
            type: "tableRow",
            content: ((row.table_row as { cells: RichText[][] }).cells ?? []).map((cell) => ({
              type: hasHeader && i === 0 ? "tableHeader" : "tableCell",
              content: [paragraph(richText(cell, ctx))],
            })),
          })),
        },
      ];
    }
    case "child_page":
    case "link_to_page": {
      const id = block.type === "child_page" ? block.id : String((data.page_id ?? data.database_id) || "");
      const target = ctx.pageFor(id);
      if (!target) {
        note("pageNotShared", String(data.title ?? "") || `https://www.notion.so/${id.replace(/-/g, "")}`);
        return block.type === "child_page" ? [paragraph([text(String(data.title ?? ""))])] : [];
      }
      return [paragraph([{ type: "pageLink", attrs: { pageId: target.id, title: target.title } }])];
    }
    case "child_database": {
      const target = ctx.pageFor(block.id);
      if (!target) {
        note("pageNotShared", String(data.title ?? ""));
        return [];
      }
      // Inline databases show in the page; full-page ones are linked.
      return target.inline === false
        ? [paragraph([{ type: "pageLink", attrs: { pageId: target.id, title: target.title } }])]
        : [{ type: "databaseBlock", attrs: { pageId: target.id } }];
    }
    case "column_list": {
      const columns = (await children()).filter((n) => n.type === "column");
      return columns.length ? [{ type: "columns", content: columns }] : [];
    }
    case "column": {
      const nested = await children();
      // Its width in the row, when it was resized in Notion: a share of the row (0 to 1).
      const ratio = typeof data.width_ratio === "number" && data.width_ratio > 0 && data.width_ratio <= 1 ? data.width_ratio : null;
      return [{ type: "column", ...(ratio ? { attrs: { width: Math.round(ratio * 10_000) / 10_000 } } : {}), content: nested.length ? nested : [paragraph()] }];
    }
    case "synced_block": {
      // The original and its copies show the same synced block; without it, the content stays as ordinary blocks.
      const nested = await children();
      const from = (data.synced_from as { block_id?: string } | null | undefined)?.block_id;
      const sourceId = ctx.synced ? await ctx.synced(from ?? block.id, !from, nested) : null;
      return sourceId ? [{ type: "syncedBlock", attrs: { sourceId } }] : nested;
    }
    case "template":
      return children();
    case "table_of_contents":
    case "breadcrumb":
      note(block.type);
      return [];
    default:
      note("unsupported", block.type);
      return [];
  }
}
