import { z } from "zod";
import { coverCreditSchema } from "./covers.js";
import { coverSchema, iconSchema, titleSchema, DESCRIPTION_MAX } from "./pages.js";
import { PROPERTY_TYPES, propertyConfigSchema, viewConfigSchema } from "./databases.js";
import { VIEW_TYPES } from "./views.js";

// The template gallery: ready-made templates that come with Nootion, templates administrators share with the whole
// server, and template files (.nootion-template.json) to carry a template from one server to another.

export const TEMPLATE_FILE_FORMAT = "nootion-template";
export const TEMPLATE_FILE_VERSION = 1;
/** The largest template file accepted, in bytes (files inside it included). */
export const TEMPLATE_FILE_MAX_BYTES = 20 * 1024 * 1024;
/** The longest name and description of a template in the gallery. */
export const TEMPLATE_NAME_MAX = 80;
export const TEMPLATE_DESCRIPTION_MAX = 300;
/** How many templates administrators may share with the whole server. */
export const SERVER_TEMPLATES_MAX = 200;

const id = z.string().uuid();

/** A page of the template: the root, a subpage, a database or a row (with its cells). */
export const templateFilePageSchema = z.object({
  id,
  parentId: id.nullable(),
  kind: z.enum(["page", "database", "row"]),
  title: titleSchema,
  icon: iconSchema.default(null),
  description: z.string().max(DESCRIPTION_MAX).default(""),
  fullWidth: z.boolean().default(false),
  /** Only "sans", "serif" or "mono": the fonts added on a server don't travel. */
  font: z.enum(["sans", "serif", "mono"]).nullable().default(null),
  cover: coverSchema.default(null),
  coverPosition: z.number().int().min(0).max(100).default(50),
  coverCredit: coverCreditSchema.nullable().default(null),
  position: z.number().int().default(0),
  /** Rows only: cell values by column id. */
  props: z.record(z.string(), z.unknown()).nullable().default(null),
  /** For a row, a row template of its database. */
  template: z.boolean().default(false),
  defaultTemplateId: id.nullable().default(null),
  /** ProseMirror JSON of the content; null for an empty page. */
  content: z
    .object({ type: z.literal("doc") })
    .passthrough()
    .nullable()
    .default(null),
});
export type TemplateFilePage = z.infer<typeof templateFilePageSchema>;

export const templateFilePropertySchema = z.object({
  id,
  databaseId: id,
  name: z.string().min(1).max(200),
  type: z.enum(PROPERTY_TYPES),
  config: propertyConfigSchema.strip().default({}),
  position: z.number().int().default(0),
});

export const templateFileViewSchema = z.object({
  id,
  databaseId: id,
  name: z.string().max(200),
  type: z.enum(VIEW_TYPES),
  config: viewConfigSchema.default({}),
  position: z.number().int().default(0),
  /** Views of a linked view (a database shown inside a page): that page and its block. */
  ownerPageId: id.nullable().default(null),
  ownerBlockId: z.string().max(100).nullable().default(null),
});

/** A file attached to one of the pages (an image, a cover…), its content in base64. */
export const templateFileAttachmentSchema = z.object({
  id,
  pageId: id,
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  data: z.string().max(TEMPLATE_FILE_MAX_BYTES * 2),
});

export const templateFileSchema = z
  .object({
    format: z.literal(TEMPLATE_FILE_FORMAT),
    version: z.literal(TEMPLATE_FILE_VERSION),
    name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX),
    description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).default(""),
    icon: iconSchema.default(null),
    /** The id of the template's own page, among `pages`. */
    root: id,
    pages: z.array(templateFilePageSchema).min(1).max(5000),
    properties: z.array(templateFilePropertySchema).max(5000).default([]),
    views: z.array(templateFileViewSchema).max(2000).default([]),
    files: z.array(templateFileAttachmentSchema).max(500).default([]),
  })
  .superRefine((file, ctx) => {
    // One tree: the root has no parent, every other page hangs from a page of the file, and ids are unique.
    const ids = new Set<string>();
    const all = [...file.pages, ...file.properties, ...file.views, ...file.files].map((x) => x.id);
    for (const x of all) {
      if (ids.has(x)) return ctx.addIssue({ code: "custom", message: "Duplicate id" });
      ids.add(x);
    }
    const pages = new Map(file.pages.map((p) => [p.id, p]));
    const root = pages.get(file.root);
    if (!root || root.kind !== "page" || root.parentId !== null) return ctx.addIssue({ code: "custom", message: "Bad root" });
    for (const p of file.pages) {
      if (p.id === file.root) continue;
      const parent = p.parentId ? pages.get(p.parentId) : undefined;
      if (!parent) return ctx.addIssue({ code: "custom", message: "Page outside the tree" });
      if ((p.kind === "row") !== (parent.kind === "database")) return ctx.addIssue({ code: "custom", message: "Bad row" });
    }
    // No loops: every page reaches the root.
    for (const p of file.pages) {
      let at: TemplateFilePage | undefined = p;
      for (let steps = 0; at && at.id !== file.root; steps++) {
        if (steps > file.pages.length) return ctx.addIssue({ code: "custom", message: "Loop" });
        at = at.parentId ? pages.get(at.parentId) : undefined;
      }
    }
    for (const x of [...file.properties, ...file.views]) {
      if (pages.get(x.databaseId)?.kind !== "database") return ctx.addIssue({ code: "custom", message: "Column or view outside a database" });
    }
    for (const v of file.views) if (v.ownerPageId && !pages.has(v.ownerPageId)) return ctx.addIssue({ code: "custom", message: "Bad view" });
    for (const f of file.files) if (!pages.has(f.pageId)) return ctx.addIssue({ code: "custom", message: "File outside the tree" });
  });
export type TemplateFile = z.infer<typeof templateFileSchema>;

/** Reads a template file's text; null when it isn't one. */
export function parseTemplateFile(text: string): TemplateFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = templateFileSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** A file name for an exported template: its name in plain letters, like themes (see themeFileName). */
export function templateFileName(name: string) {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9._ -]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "") || "template";
  return `${base}.nootion-template.json`;
}

/** The ready-made templates that come with Nootion. */
export const BUILTIN_TEMPLATES = ["project", "crm", "meeting", "wiki", "journal", "reading", "budget"] as const;
export type BuiltinTemplate = (typeof BUILTIN_TEMPLATES)[number];

export type GallerySource = "builtin" | "server" | "space";

/** A template as the gallery lists it. */
export interface GalleryTemplate {
  /** "builtin:<key>", the id of a server template, or the id of a template page of a space. */
  id: string;
  source: GallerySource;
  name: string;
  description: string;
  icon: string | null;
  /** Ready-made ones only: work or personal. */
  category: "work" | "personal" | null;
  /** What it holds: subpages and databases (with how many rows), at its first level. */
  contents: { kind: "page" | "database"; title: string; icon: string | null; rows?: number }[];
  /** Server templates: the template page it was shared from, if it still exists and the reader can open it. */
  sourcePageId?: string | null;
  updatedAt?: number;
}

export interface GalleryList {
  templates: GalleryTemplate[];
}

/** "Use this template": in an empty page (`pageId`), or as a new page at the top of a space. */
export const useGalleryTemplateInput = z
  .object({
    id: z.string().min(1).max(100),
    pageId: z.string().min(1).optional(),
    workspaceId: z.string().min(1).optional(),
  })
  .refine((v) => !!v.pageId !== !!v.workspaceId);

/** Shares a template page with the whole server (or updates the copy shared before). */
export const publishTemplateInput = z.object({
  pageId: z.string().min(1),
  description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).optional(),
});

export const updateServerTemplateInput = z.object({
  name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX).optional(),
  description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).optional(),
  icon: iconSchema.optional(),
});
