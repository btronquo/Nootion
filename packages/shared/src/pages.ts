import { z } from "zod";
import type { PublicSiteInfo } from "./sites.js";
import type { WorkspaceRole } from "./workspaces.js";
import { coverCreditSchema, type CoverCredit } from "./covers.js";
import { pageFontSchema } from "./fonts.js";
import { propertiesDisplaySchema, type PropertiesDisplay } from "./page-properties.js";

/**
 * Access level on a page, from lowest to highest.
 * full: edit, share, publish and delete. editor: edit content and create subpages.
 */
export const PAGE_ROLES = ["viewer", "commenter", "editor", "full"] as const;
export type PageRole = (typeof PAGE_ROLES)[number];

export function roleRank(role: PageRole | null | undefined): number {
  return role ? PAGE_ROLES.indexOf(role) + 1 : 0;
}

export function atLeast(role: PageRole | null | undefined, min: PageRole): boolean {
  return roleRank(role) >= roleRank(min);
}

export function maxRole(a: PageRole | null, b: PageRole | null): PageRole | null {
  return roleRank(a) >= roleRank(b) ? a : b;
}

/** Page access granted by membership of the page's workspace. */
export const WORKSPACE_ROLE_TO_PAGE_ROLE: Record<WorkspaceRole, PageRole> = {
  owner: "full",
  editor: "full",
  commenter: "commenter",
  viewer: "viewer",
};

/**
 * "block": the content of a synced block, shown in several pages. It lives in a hidden page of its own, under the page
 * where it was made, absent from page trees and from search results (which show its host page instead).
 */
export const PAGE_KINDS = ["page", "database", "row", "block"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export interface PageSummary {
  id: string;
  kind: PageKind;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: number;
}

export interface PageDetail extends PageSummary {
  role: PageRole;
  /** Ancestors the user can see, from the root down to the parent. */
  breadcrumb: { id: string; kind: PageKind; title: string; icon: string | null }[];
  /** Databases only: the few lines shown under the title. */
  description: string;
  /** Content uses the whole window width instead of a centered column. */
  fullWidth: boolean;
  /** The page's own font; null follows the server's default (see PageFonts). */
  font: string | null;
  /** Rows only: how their properties show on this page, for everyone; null follows each reader's choice in Appearance. */
  propertiesDisplay: PropertiesDisplay | null;
  cover: string | null;
  coverPosition: number;
  /** The photographer of a cover found in a photo library. */
  coverCredit: CoverCredit | null;
  /**
   * Rows only: the file column the cover comes from, when it holds an image (see PropertyConfig.cover). `cover` is
   * then that image, and the cover set by hand stays saved underneath.
   */
  coverProperty?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  /** The reader's own home page. */
  home: boolean;
  /** A page template, or (for a row) a row template of its database. */
  template: boolean;
  /** Locked: the content is read-only for everyone until someone who can edit unlocks it (for a database: its columns and views). */
  locked: boolean;
  /** A daily note: the day it is about ("YYYY-MM-DD"); null for other pages. */
  journalDate: string | null;
  /** The reader's own journal, the page their daily notes live under. */
  journal: boolean;
}

/** A page the user opened lately, for "Recently visited". */
export interface RecentPage extends PageSummary {
  cover: string | null;
  coverPosition: number;
  visitedAt: string;
}

export interface PageShare {
  userId: string;
  name: string;
  email: string;
  role: PageRole;
  /** The person is a guest of the server (see USER_ROLES). */
  guest: boolean;
  /** Set when the share comes from an ancestor page. */
  inheritedFrom: { id: string; title: string } | null;
}

export interface PublicLinkInfo {
  token: string;
  includeSubpages: boolean;
  url: string;
  /** Visitors type a password first. The password itself is never sent back. */
  hasPassword: boolean;
  /** When the link stops working (ISO), or null for never. */
  expiresAt: string | null;
  /** The end date has passed: the link shows "expired" until it is extended. */
  expired: boolean;
  /** The link published as a mini-site (see sites.ts). */
  site: PublicSiteInfo;
}

/** Longest and shortest password a public link accepts. */
export const PUBLIC_LINK_PASSWORD_MIN = 4;
export const PUBLIC_LINK_PASSWORD_MAX = 200;

/**
 * Protection of a public link or a public form. Left out, a field keeps its value; `password: null` removes the
 * password, `expiresAt: null` makes the link work forever.
 */
export const publicLinkProtectionInput = z.object({
  password: z.string().min(PUBLIC_LINK_PASSWORD_MIN).max(PUBLIC_LINK_PASSWORD_MAX).nullable().optional(),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type PublicLinkProtectionInput = z.infer<typeof publicLinkProtectionInput>;

/** What a visitor is told when a public link or form can't be opened yet: a password to type, or nothing to do. */
export type PublicLinkLock = "password_required" | "link_expired";

export interface TrashedPage {
  id: string;
  title: string;
  icon: string | null;
  deletedAt: string;
}

export const titleSchema = z.string().max(500);
export const iconSchema = z.string().max(64).nullable();

/** Built-in cover gradients, stored as "gradient:<name>". */
export const COVER_GRADIENTS = ["sunset", "ocean", "forest", "dusk", "peach", "slate"] as const;

/** A page cover: an attachment of the page, an https image link, or "gradient:<name>". */
export const coverSchema = z
  .string()
  .max(2048)
  .refine(
    (v) =>
      /^\/api\/attachments\/[0-9a-f-]{36}$/.test(v) ||
      /^https?:\/\/\S+$/.test(v) ||
      (v.startsWith("gradient:") && (COVER_GRADIENTS as readonly string[]).includes(v.slice(9))),
  )
  .nullable();

export const createPageInput = z.object({
  workspaceId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  title: titleSchema.default(""),
  icon: iconSchema.optional(),
  /** Full width from the start; by default, as the creator chose in My account › Appearance. */
  fullWidth: z.boolean().optional(),
  /** Adds a link to the new page at the end of its parent (the default). False when the caller places the link itself. */
  linkInParent: z.boolean().default(true),
});
export type CreatePageInput = z.infer<typeof createPageInput>;

/** Longest description of a database, in characters. */
export const DESCRIPTION_MAX = 2000;

export const updatePageInput = z.object({
  title: titleSchema.optional(),
  icon: iconSchema.optional(),
  /** Databases only: the few lines shown under the title. */
  description: z.string().max(DESCRIPTION_MAX).optional(),
  fullWidth: z.boolean().optional(),
  /** The page's own font, or null to follow the server's default. */
  font: pageFontSchema.optional(),
  /** Rows only: how their properties show on this page, or null to follow each reader's choice. */
  propertiesDisplay: propertiesDisplaySchema.nullable().optional(),
  cover: coverSchema.optional(),
  coverPosition: z.number().int().min(0).max(100).optional(),
  /** Goes with `cover`: a cover changed without it has no credit. */
  coverCredit: coverCreditSchema.optional(),
  /** Pages only: offered as a template when starting an empty page. */
  template: z.boolean().optional(),
  /** Locks or unlocks the content (for a database: its columns and views). */
  locked: z.boolean().optional(),
});

export const movePageInput = z.object({
  parentId: z.string().min(1).nullable(),
  /** Index among the new siblings; appended at the end when omitted. */
  index: z.number().int().min(0).optional(),
  /** Another space to move it to, with its subpages; the page's own space when omitted. */
  workspaceId: z.string().min(1).optional(),
});

export const sharePageInput = z.object({ userId: z.string().min(1), role: z.enum(PAGE_ROLES) });

/** What a guest can be given on a page: everything but managing it (sharing, public link). */
export const GUEST_PAGE_ROLES = ["viewer", "commenter", "editor"] as const;
export type GuestPageRole = (typeof GUEST_PAGE_ROLES)[number];

/** "Invite a guest" from the share dialog: someone without an account, by e-mail. */
export const inviteGuestInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(GUEST_PAGE_ROLES).default("viewer"),
});
export type InviteGuestInput = z.infer<typeof inviteGuestInput>;

/** A guest invited on a page who hasn't created their account yet. */
export interface PendingGuest {
  id: string;
  email: string;
  role: GuestPageRole;
  expiresAt: string;
}

/** Turns the link on or changes it. Left out, `includeSubpages` keeps its value (on for a new link). */
export const publicLinkInput = publicLinkProtectionInput.extend({ includeSubpages: z.boolean().optional() });
export const publicLinkUnlockInput = z.object({ password: z.string().min(1).max(PUBLIC_LINK_PASSWORD_MAX) });

/** A synced block, as one of the pages it is shown in sees it (GET /api/synced-blocks/:id). */
export interface SyncedBlockInfo {
  id: string;
  /** The page where it was made, where its content lives. */
  host: { id: string; title: string; icon: string | null };
  role: PageRole;
  locked: boolean;
  /** Its content, as the editor's JSON. */
  content: unknown;
  /** Pages it is shown in, among those the user can read. */
  pages: { id: string; title: string; icon: string | null }[];
}

/** A synced block offered by "/synced". */
export interface SyncedBlockSummary {
  id: string;
  host: { id: string; title: string; icon: string | null };
  /** The start of its text. */
  preview: string;
  updatedAt: string;
}

export const createSyncedBlockInput = z.object({
  /** The blocks it starts with (those turned into a synced block); an empty paragraph when missing. */
  content: z.array(z.unknown()).max(5000).optional(),
});

/** A page found by the search. */
export interface SearchResult {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database" | "row";
  /** Titles of the parent pages the user can see, from the top. */
  path: string[];
  /** Extract of the content; matched words are between \u0001 and \u0002. */
  snippet: string;
  /** Set when the match is in a file attached to the page (its name or its text). */
  file?: { id: string; name: string };
  /** Where the words were found: the title, the content, or (rows) the values of the cells. */
  match?: "title" | "content" | "cells";
  /** When the page last changed (ISO). */
  updatedAt?: string;
}

/** What a search can be narrowed to: pages, databases, database rows, attached files. */
export const SEARCH_KINDS = ["page", "database", "row", "file"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** Relative periods offered for "edited since" ("7d": the last 7 days); a date (YYYY-MM-DD) works too. */
export const EDITED_SINCE_PRESETS = ["1d", "7d", "30d", "365d"] as const;
const EDITED_SINCE = /^(\d{1,4}d|\d{4}-\d{2}-\d{2})$/;

/** Filters of a search, as query parameters of GET /api/search and in saved searches. */
export const searchFiltersSchema = z.object({
  /** A space. */
  workspaceId: z.string().min(1).max(100).optional(),
  kind: z.enum(SEARCH_KINDS).optional(),
  /** Rows of one database. */
  databaseId: z.string().min(1).max(100).optional(),
  /** Pages created by this person. */
  authorId: z.string().min(1).max(100).optional(),
  /** Pages changed since: a number of days ("7d") or a date ("2026-01-31"). */
  editedSince: z.string().regex(EDITED_SINCE).optional(),
});
export type SearchFilters = z.infer<typeof searchFiltersSchema>;

/** The time (ms) an "edited since" filter starts from, or null when it is not valid. */
export function editedSinceTime(value: string, now = Date.now()): number | null {
  if (!EDITED_SINCE.test(value)) return null;
  if (value.endsWith("d")) return now - Number(value.slice(0, -1)) * 86_400_000;
  const time = new Date(`${value}T00:00:00`).getTime();
  return Number.isNaN(time) ? null : time;
}

/** True when at least one filter is set. */
export const hasSearchFilters = (f: SearchFilters) => Object.values(f).some((v) => v !== undefined && v !== "");

export const savedSearchInput = z.object({
  name: z.string().trim().min(1).max(100),
  query: z.string().max(200).default(""),
  filters: searchFiltersSchema.default({}),
});

export const updateSavedSearchInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  query: z.string().max(200).optional(),
  filters: searchFiltersSchema.optional(),
});

/** A search with its filters that a user saved under a name. */
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: SearchFilters;
  createdAt: string;
}

/** A database the user can read, for the search's database filter. */
export interface SearchDatabase {
  id: string;
  title: string;
  icon: string | null;
  workspaceId: string;
}

/** New order of the user's favorites: every favorite page id, in order. */
export const reorderFavoritesInput = z.object({ pageIds: z.array(z.string().min(1)).max(1000) });

/** A version in a page's history. */
export interface PageVersion {
  id: string;
  createdAt: string;
  title: string;
  /** People who edited the page since the version before. */
  authors: { id: string; name: string }[];
  /** Set when this version came from restoring an older one: when that one was made. */
  restoredFrom: string | null;
  /** Set when an app or AI agent wrote this version through the API: its token's name. */
  agent: string | null;
}

/** A page that links to or mentions another one. */
export interface Backlink extends PageSummary {
  /** Text around the link, to see what it says. */
  excerpt: string;
}

/** What a reference to a block (a `blockMention` node) shows: the start of the block's text, and its page. */
export interface BlockPreview {
  /** Where the block is now (it may have moved since the reference was made). */
  pageId: string;
  blockId: string;
  pageTitle: string;
  pageIcon: string | null;
  /** The block's text, cut short; empty for a block without text (an image, a database…). */
  text: string;
  /** The kind of block ("paragraph", "image"…). */
  type: string;
}

/** A block found by its words, to make a reference to it ("((" in the editor, or the API). */
export interface BlockSearchResult {
  pageId: string;
  pageTitle: string;
  pageIcon: string | null;
  /** The block's id; null when it has none yet (made by POST /api/blocks/anchor, with the path). */
  blockId: string | null;
  /** Where the block is in the page's content: the index at each level. */
  path: number[];
  text: string;
  type: string;
}

/** A citation of a block: the page it is in, the line around it, and its rank among that page's citations of the block. */
export interface BlockCitation extends Backlink {
  /** To go to it ("#cite-<block>-<index>"): its rank among the citations of the block in the page's content. */
  index: number | null;
  /**
   * When it is in a synced block the page shows: that block's id (its `sourceId`); the rank is in its content
   * ("#cite-<block>-<index>~<synced>").
   */
  synced?: string;
}

/** The blocks of a page cited elsewhere: for each block's id, every citation of it, in pages readable by you. */
export type BlockReferences = Record<string, BlockCitation[]>;

/** A page icon can be an emoji, or an image uploaded by someone ("icon:<id>"). */
export const CUSTOM_ICON_PREFIX = "icon:";
export const ICON_MAX_BYTES = 1024 * 1024;
export const customIconId = (icon: string | null | undefined): string | null =>
  icon?.startsWith(CUSTOM_ICON_PREFIX) ? icon.slice(CUSTOM_ICON_PREFIX.length) : null;
export const customIconUrl = (id: string) => `/api/icons/${id}/image`;
/** A callout's icon can also come from the built-in library of neutral icons ("lucide:<name>"). */
export const LIBRARY_ICON_PREFIX = "lucide:";
export const libraryIconName = (icon: string | null | undefined): string | null =>
  icon?.startsWith(LIBRARY_ICON_PREFIX) && /^[a-z0-9-]+$/.test(icon.slice(LIBRARY_ICON_PREFIX.length)) ? icon.slice(LIBRARY_ICON_PREFIX.length) : null;
/** An icon that is an emoji (not an uploaded image nor a library icon), which can be written as text. */
export const isEmojiIcon = (icon: string | null | undefined): icon is string => !!icon && !customIconId(icon) && !icon.startsWith(LIBRARY_ICON_PREFIX);

export interface CustomIcon {
  id: string;
  name: string;
  url: string;
  /** Whether the reader may delete it: who uploaded it, and administrators. */
  canDelete: boolean;
}
/** The icon as text before a title (in notifications, exports…): the emoji, or nothing for an image. */
export const iconText = (icon: string | null | undefined): string => (icon && !customIconId(icon) ? `${icon} ` : "");

/** A page in "All pages": where it is, who made it, when it changed. */
export interface LibraryPage extends PageSummary {
  /** The space's name, or null for the reader's personal space. */
  workspaceName: string | null;
  /** Titles of the ancestors the reader can see, from the top. */
  path: string[];
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The pages and how they are linked, for the graph. */
export interface PageGraph {
  nodes: {
    id: string;
    title: string;
    icon: string | null;
    kind: PageKind;
    workspaceId: string;
    /** A database row's tags (with `rows`): the options of its select and multi-select cells, as GraphTag keys. */
    tags?: string[];
  }[];
  /**
   * "child": a subpage of `source`, or a row of the database `source`; "link": `source` links to or mentions `target`,
   * or a relation cell of the row `source` holds the row `target`.
   */
  links: { source: string; target: string; kind: "child" | "link" }[];
  /** The tags the graph can be filtered by: the select and multi-select columns of the databases in it. */
  tags: GraphTagProperty[];
}

/** A select or multi-select column of a database, and its options, to filter the graph by. */
export interface GraphTagProperty {
  databaseId: string;
  databaseTitle: string;
  propertyId: string;
  propertyName: string;
  /** `key` is "propertyId:optionId", as in the rows' `tags`. */
  options: { key: string; name: string; color: string }[];
}

/** The key of a tag: an option of a column. */
export const graphTagKey = (propertyId: string, optionId: string) => `${propertyId}:${optionId}`;
