import { sql } from "drizzle-orm";
import { blob, index, type AnySQLiteColumn, integer, primaryKey, sqliteTable, sqliteView, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CoverCredit, CustomTheme, DatabaseFormConfig, PdfHighlightColor, PdfRect, ShortcutId } from "@nootion/shared";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    // "guest": someone from outside, who only sees the pages shared with them (see guests.ts).
    role: text("role", { enum: ["admin", "member", "guest"] })
      .notNull()
      .default("member"),
    disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
    // File name of the profile picture in <data>/avatars, or null.
    avatar: text("avatar"),
    // Interface language ("en", "fr"…).
    locale: text("locale").notNull().default("en"),
    // The user's home page (a page of their personal workspace), created on first visit.
    homePageId: text("home_page_id"),
    // The page quick notes land in (in their personal workspace), created on first capture.
    inboxPageId: text("inbox_page_id"),
    // The page daily notes live under (in their personal workspace), created on the first one (see journal.ts).
    journalPageId: text("journal_page_id"),
    // The page template each new daily note is a copy of; null for an empty page.
    journalTemplateId: text("journal_template_id"),
    // "Today's note" shows in the sidebar, the palette and with Ctrl+Alt+J; off until the person turns it on.
    dailyNotes: integer("daily_notes", { mode: "boolean" }).notNull().default(false),
    // "Local graph" is offered in the page menus and the palette; on until the person turns it off.
    localGraph: integer("local_graph", { mode: "boolean" }).notNull().default(true),
    // "Restore this block" is offered on the changes shown in a page's history; on until the person turns it off.
    blockRestore: integer("block_restore", { mode: "boolean" }).notNull().default(true),
    pdfPreview: integer("pdf_preview", { mode: "boolean" }).notNull().default(true),
    // A page this person creates opens with the cursor in its title, ready to be named; on until they turn it off.
    nameNewPages: integer("name_new_pages", { mode: "boolean" }).notNull().default(true),
    // The pages and database rows this person creates start full width; off until they turn it on.
    fullWidthPages: integer("full_width_pages", { mode: "boolean" }).notNull().default(false),
    // The app-wide keyboard shortcuts this person changed, by action ("search": "Mod+P"); "" turns one off.
    shortcuts: text("shortcuts", { mode: "json" }).$type<Partial<Record<ShortcutId, string>>>().notNull().default({}),
    // The currency of the currency columns this person creates (ISO 4217).
    defaultCurrency: text("default_currency").notNull().default("EUR"),
    // How the properties of database rows opened as pages show for this person, unless a page chooses for everyone.
    pageProperties: text("page_properties", { enum: ["shown", "collapsed", "hidden"] })
      .notNull()
      .default("shown"),
    // E-mails the user turned off, by kind (EmailPrefs); missing kinds are on.
    emailPrefs: text("email_prefs", { mode: "json" }).$type<Record<string, boolean>>().notNull().default({}),
    // The colour themes the user made (My account › Themes), in order.
    themes: text("themes", { mode: "json" }).$type<CustomTheme[]>().notNull().default([]),
    // The account at the SSO provider (the "sub" of its tokens), once linked.
    ssoSubject: text("sso_subject").unique(),
    // The provider's id for the account, given over SCIM.
    scimExternalId: text("scim_external_id"),
    // The newest release this administrator said not to be told about again.
    dismissedUpdate: text("dismissed_update"),
    // The release whose "What's new" this user last closed; "" for a new account, null for one from before 3.4.
    seenVersion: text("seen_version").default(""),
    // The guided tour of what Nootion can do is still to be shown: true for a new account, false for one from before 3.7.
    tourPending: integer("tour_pending", { mode: "boolean" }).notNull().default(true),
    // Two-factor sign-in: the authenticator app's secret (encrypted with APP_SECRET), null while it is off.
    totpSecret: text("totp_secret"),
    // A secret shown to the user but not confirmed with a code yet.
    totpPending: text("totp_pending"),
    // The last 30-second step a code was accepted for: a code works only once.
    totpLastStep: integer("totp_last_step"),
    // SHA-256 of the unused recovery codes.
    recoveryCodes: text("recovery_codes", { mode: "json" }).$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);

/** A password checked, waiting for the second factor: the cookie that finishes the sign-in. */
export const loginChallenges = sqliteTable("login_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Wrong codes typed for it: past a few, the password has to be typed again.
  attempts: integer("attempts").notNull().default(0),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
});

/** A passkey: a key pair kept by the person's device (or password manager), which signs them in on its own. */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The credential id the authenticator gave, in base64url.
    credentialId: text("credential_id").notNull(),
    // The public key, COSE-encoded: the private key never leaves the device.
    publicKey: blob("public_key", { mode: "buffer" }).notNull(),
    // The authenticator's signature counter (0 for most synced passkeys).
    counter: integer("counter").notNull().default(0),
    transports: text("transports", { mode: "json" }).$type<string[]>().notNull().default([]),
    // Synced to the person's other devices (a password manager, the phone's keychain).
    backedUp: integer("backed_up", { mode: "boolean" }).notNull().default(false),
    name: text("name").notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("passkeys_credential_unique").on(t.credentialId), index("passkeys_user_idx").on(t.userId)],
);

/** A WebAuthn challenge waiting for the device's answer: adding a passkey (user known) or signing in (user not known yet). */
export const passkeyChallenges = sqliteTable("passkey_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose", { enum: ["register", "login"] }).notNull(),
  challenge: text("challenge").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    // SHA-256 of the cookie token: a leaked database does not leak live sessions.
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const invitations = sqliteTable("invitations", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  email: text("email"),
  role: text("role", { enum: ["admin", "member", "guest"] })
    .notNull()
    .default("member"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // A guest's invitation: the page shared with them, and how, once their account exists.
  pageId: text("page_id").references((): AnySQLiteColumn => pages.id, { onDelete: "cascade" }),
  pageRole: text("page_role", { enum: ["viewer", "commenter", "editor"] }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  usedBy: text("used_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["personal", "shared"] }).notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "editor", "commenter", "viewer"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("workspace_members_user_idx").on(t.userId)],
);

export const pages = sqliteTable(
  "pages",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentId: text("parent_id"),
    // "database": the page is a database (its rows are its children). "row": a database row. "block": the content of a
    // synced block, under the page where it was made (synced-blocks.ts).
    kind: text("kind", { enum: ["page", "database", "row", "block"] })
      .notNull()
      .default("page"),
    title: text("title").notNull().default(""),
    icon: text("icon"),
    // Databases only: a few lines shown under the title (a database page has rows, not free text).
    description: text("description").notNull().default(""),
    fullWidth: integer("full_width", { mode: "boolean" }).notNull().default(false),
    /** The page's font ("sans", "serif", "mono" or a custom font of the server, see pageFontSchema); null follows the server's default. */
    font: text("font"),
    /** Rows only: how their properties show on this page, for everyone ("shown", "collapsed", "hidden"); null follows each reader's choice. */
    propertiesDisplay: text("properties_display", { enum: ["shown", "collapsed", "hidden"] }),
    /** Banner at the top of the page: an attachment, an image link or a built-in gradient (see coverSchema). */
    cover: text("cover"),
    /** Vertical position of the cover image, from 0 (top) to 100 (bottom). */
    coverPosition: integer("cover_position").notNull().default(50),
    /** The photographer of a cover found in a photo library (CoverCredit); null otherwise. */
    coverCredit: text("cover_credit", { mode: "json" }).$type<CoverCredit>(),
    // Fractional-free ordering: siblings are sorted by position, then creation time.
    position: integer("position").notNull().default(0),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
    // Who changed the page (title, content, cells) last; null until someone does, or for changes made on another device.
    updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
    // Set on the page that was moved to the trash; its descendants are trashed through it.
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    deletedBy: text("deleted_by").references(() => users.id, { onDelete: "set null" }),
    // Collaborative document (Yjs update encoding). Source of truth for the content.
    contentState: blob("content_state", { mode: "buffer" }),
    // Derived from contentState on every save: ProseMirror JSON (exports, public pages) and plain text (search).
    contentJson: text("content_json", { mode: "json" }),
    contentText: text("content_text"),
    // Rows only: their cell values as plain text ("Customer: Dupont · Status: Paid"), for search (search-index.ts).
    cellsText: text("cells_text"),
    // Rows only: cell values by property id.
    props: text("props", { mode: "json" }).$type<Record<string, unknown>>(),
    // Sync with another Nootion (desktop app, sync.ts): when the page last changed (ms), and when each of its fields
    // did, by column name, or "p:<property id>" for a cell.
    syncClock: integer("sync_clock").notNull().default(0),
    fieldClock: text("field_clock", { mode: "json" }).$type<Record<string, number>>(),
    // A page template (offered when starting an empty page), or a row template of its database (hidden from its rows).
    template: integer("template", { mode: "boolean" }).notNull().default(false),
    // Databases only: the row template new rows start from, if any.
    defaultTemplateId: text("default_template_id"),
    // Locked: the content (and, for a database, its columns and views) can't be changed until someone unlocks it.
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    // Daily notes only: the day ("YYYY-MM-DD") the note is about, whatever its title becomes (see journal.ts).
    journalDate: text("journal_date"),
  },
  (t) => [
    index("pages_workspace_idx").on(t.workspaceId),
    index("pages_journal_idx").on(t.parentId, t.journalDate),
    // Children of a page; with the clocks, so that a database's version is read from the index alone (databaseVersion).
    index("pages_parent_clock_idx").on(t.parentId, t.syncClock, t.updatedAt),
  ],
);

/** Pages a user starred, in the order shown at the top of their sidebar. */
export const favorites = sqliteTable(
  "favorites",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.pageId] })],
);

export const pagePermissions = sqliteTable(
  "page_permissions",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["full", "editor", "commenter", "viewer"] }).notNull(),
    grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.userId] }), index("page_permissions_user_idx").on(t.userId)],
);

/**
 * Groups of people, made by administrators (or by the company's directory through SCIM). A space or a page is shared
 * with a group as with a person: everyone in it gets that access, and permissions.ts takes the best of the person's
 * own access and that of their groups. Guests are never in a group.
 */
export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  // The group's id in the company's directory, when SCIM made it.
  scimExternalId: text("scim_external_id"),
  // Made through SCIM: its members follow the directory.
  scim: integer("scim", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const groupMembers = sqliteTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("group_members_user_idx").on(t.userId)],
);

/** A shared space opened to a group. Never "owner": the people who manage a space are named one by one. */
export const workspaceGroupMembers = sqliteTable(
  "workspace_group_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["editor", "commenter", "viewer"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.groupId] }), index("workspace_group_members_group_idx").on(t.groupId)],
);

/** A page shared with a group (and its subpages, as for a person). */
export const pageGroupPermissions = sqliteTable(
  "page_group_permissions",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["full", "editor", "commenter", "viewer"] }).notNull(),
    grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.groupId] }), index("page_group_permissions_group_idx").on(t.groupId)],
);

/**
 * Who is in a space, and who a page is shared with, counting groups: one row per person and way in (someone in a space
 * directly and through a group has two rows; take the best role). Views made by migration 0047.
 */
export const effectiveWorkspaceMembers = sqliteView("effective_workspace_members", {
  workspaceId: text("workspace_id").notNull(),
  userId: text("user_id").notNull(),
  role: text("role", { enum: ["owner", "editor", "commenter", "viewer"] }).notNull(),
}).existing();

export const effectivePagePermissions = sqliteView("effective_page_permissions", {
  pageId: text("page_id").notNull(),
  userId: text("user_id").notNull(),
  role: text("role", { enum: ["full", "editor", "commenter", "viewer"] }).notNull(),
}).existing();

export const publicLinks = sqliteTable("public_links", {
  // One public link per page; the token is random and unguessable.
  pageId: text("page_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  includeSubpages: integer("include_subpages", { mode: "boolean" }).notNull().default(true),
  // Optional protection: visitors type the password first (argon2 hash), and the link stops working after the date.
  passwordHash: text("password_hash"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  // Mini-site: the page and its subpages published as a site, with a header, a search box and the site's own colour.
  site: integer("site", { mode: "boolean" }).notNull().default(false),
  siteTitle: text("site_title"),
  siteDescription: text("site_description"),
  // The image shown when the site is shared (an attachment of the published page); null: the page's cover.
  siteImage: text("site_image"),
  // The site's accent colour (#rrggbb); null: the server's blue.
  siteAccent: text("site_accent"),
  // A domain of its own (docs.example.org), lower-case, pointed at this server.
  siteDomain: text("site_domain").unique(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const attachments = sqliteTable(
  "attachments",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    // Text read from the file (PDF text, OCR of images and scans), for search.
    text: text("text"),
    textStatus: text("text_status", { enum: ["pending", "done", "unsupported", "failed"] })
      .notNull()
      .default("pending"),
  },
  (t) => [index("attachments_page_idx").on(t.pageId)],
);

/**
 * Attached files that nothing showed at the last sweep (attachment-uses.ts), and since when: one still unused after
 * a grace period is deleted, row and file. One used again leaves this table.
 */
export const attachmentUnused = sqliteTable("attachment_unused", {
  attachmentId: text("attachment_id")
    .primaryKey()
    .references(() => attachments.id, { onDelete: "cascade" }),
  since: integer("since", { mode: "timestamp_ms" }).notNull(),
});

export const databaseProperties = sqliteTable(
  "database_properties",
  {
    id: text("id").primaryKey(),
    databaseId: text("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull(),
    config: text("config", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    /** When it last changed (ms), for sync. */
    syncClock: integer("sync_clock").notNull().default(0),
  },
  (t) => [index("database_properties_db_idx").on(t.databaseId)],
);

export const databaseViews = sqliteTable(
  "database_views",
  {
    id: text("id").primaryKey(),
    databaseId: text("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull().default("table"),
    config: text("config", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    /** When it last changed (ms), for sync. */
    syncClock: integer("sync_clock").notNull().default(0),
    /**
     * Views of a linked view: the page showing the database and the id of its block there (`linkId`). Views without
     * an owner are those of the database itself.
     */
    ownerPageId: text("owner_page_id").references(() => pages.id, { onDelete: "cascade" }),
    ownerBlockId: text("owner_block_id"),
    /** Since when the block is no longer in its page (ms): its views go after a while, so that undo can bring them back. */
    orphanedAt: integer("orphaned_at"),
    /**
     * Another data source: the database whose rows and columns this view shows, among the tabs of `databaseId` (or of
     * its linked view). Its settings name that database's columns. Null: the rows of `databaseId` itself.
     */
    sourceId: text("source_id").references(() => pages.id, { onDelete: "cascade" }),
  },
  (t) => [
    index("database_views_db_idx").on(t.databaseId),
    index("database_views_owner_idx").on(t.ownerPageId, t.ownerBlockId),
    index("database_views_source_idx").on(t.sourceId),
  ],
);

export const plugins = sqliteTable("plugins", {
  id: text("id").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  /** Setting values by key; passwords are encrypted. */
  settings: text("settings", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** What a plugin keeps for one user (e.g. their account on another service), encrypted. */
export const pluginUserData = sqliteTable(
  "plugin_user_data",
  {
    pluginId: text("plugin_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.pluginId, t.userId] })],
);

/** Notion workspace imported into a Nootion space: its integration token, for importing again. */
export const notionConnections = sqliteTable("notion_connections", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  // Encrypted with APP_SECRET.
  token: text("token").notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  lastImportAt: integer("last_import_at", { mode: "timestamp_ms" }),
});

/** Which Nootion page each imported Notion page, database or row became: a new import updates them. */
export const notionLinks = sqliteTable(
  "notion_links",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    notionId: text("notion_id").notNull(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // Notion's last_edited_time when it was imported: unchanged pages are skipped next time.
    notionEditedAt: text("notion_edited_at"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.notionId] }), index("notion_links_page_idx").on(t.pageId)],
);

/** Which Nootion column each imported Notion database property became. */
export const notionPropertyLinks = sqliteTable(
  "notion_property_links",
  {
    propertyId: text("property_id")
      .primaryKey()
      .references(() => databaseProperties.id, { onDelete: "cascade" }),
    databaseId: text("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    notionPropertyId: text("notion_property_id").notNull(),
  },
  (t) => [uniqueIndex("notion_property_links_unique").on(t.databaseId, t.notionPropertyId)],
);

/** Private iCal links: a user's read-only feed of the dates shown by one calendar block. */
export const calendarFeeds = sqliteTable(
  "calendar_feeds",
  {
    // Random and unguessable; calendar apps keep the whole link, so it is stored as is, like public links.
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // The block's id attribute, in the page content.
    blockId: text("block_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("calendar_feeds_block_unique").on(t.userId, t.pageId, t.blockId)],
);

/** Last time each user opened each page, for "Recently visited". */
export const pageVisits = sqliteTable(
  "page_visits",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    visitedAt: integer("visited_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.pageId] }), index("page_visits_recent_idx").on(t.userId, t.visitedAt)],
);

/** Versions of a page's content kept over time, for its history. */
export const pageSnapshots = sqliteTable(
  "page_snapshots",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    // ProseMirror JSON of the content at that time.
    content: text("content", { mode: "json" }).notNull(),
    // Who edited the page since the previous version.
    authors: text("authors", { mode: "json" }).$type<string[]>().notNull().default([]),
    // Set on the version a restore produced: when the restored version was made.
    restoredFrom: integer("restored_from", { mode: "timestamp_ms" }),
    // Set on a version written by an app or AI agent through the API: its token's name.
    agent: text("agent"),
    createdAt: createdAt(),
  },
  (t) => [index("page_snapshots_page_idx").on(t.pageId, t.createdAt)],
);

/** Reminders set on dates written in pages: one per date and per page, for the user who set it. */
export const reminders = sqliteTable(
  "reminders",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // The date's id in the page content.
    mentionId: text("mention_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The date as written: "2026-11-15" or "2026-11-15T09:00".
    date: text("date").notNull(),
    remindAt: integer("remind_at", { mode: "timestamp_ms" }).notNull(),
    // The line of text the date is in.
    text: text("text").notNull().default(""),
    // Sent to the user's devices.
    notifiedAt: integer("notified_at", { mode: "timestamp_ms" }),
    // Marked as done by the user.
    dismissedAt: integer("dismissed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reminders_mention_unique").on(t.pageId, t.mentionId), index("reminders_user_idx").on(t.userId, t.remindAt)],
);

/** Devices that receive notifications (Web Push), one per browser or installed app. */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/** Personal API tokens: each one acts as its user, limited to some spaces, and possibly to reading. */
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // SHA-256 of the token: it is shown once, at creation.
    tokenHash: text("token_hash").notNull(),
    // Its first characters, to tell tokens apart in the list.
    prefix: text("prefix").notNull(),
    workspaceIds: text("workspace_ids", { mode: "json" }).$type<string[]>().notNull(),
    readOnly: integer("read_only", { mode: "boolean" }).notNull().default(true),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    // Tokens given to an app connected with OAuth: the app, and the token that renews the access when it expires.
    clientId: text("client_id").references(() => oauthClients.id, { onDelete: "cascade" }),
    refreshHash: text("refresh_hash"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("api_tokens_hash_unique").on(t.tokenHash),
    uniqueIndex("api_tokens_refresh_unique").on(t.refreshHash),
    index("api_tokens_user_idx").on(t.userId),
  ],
);

/** Apps that registered themselves to connect with OAuth (such as Claude's connectors). */
export const oauthClients = sqliteTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  redirectUris: text("redirect_uris", { mode: "json" }).$type<string[]>().notNull(),
  createdAt: createdAt(),
});

/** Codes given to an app once the user allowed it, exchanged within minutes for its token. */
export const oauthCodes = sqliteTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  // PKCE: the S256 hash of the secret the app proves it holds.
  codeChallenge: text("code_challenge").notNull(),
  workspaceIds: text("workspace_ids", { mode: "json" }).$type<string[]>().notNull(),
  readOnly: integer("read_only", { mode: "boolean" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

/** What apps and agents changed with a user's tokens, for "My account". */
export const agentActivity = sqliteTable(
  "agent_activity",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The token's name when it was used: kept after the token is revoked.
    agent: text("agent").notNull(),
    // What was done, e.g. "page.create", "content.replace", "row.update".
    action: text("action").notNull(),
    pageId: text("page_id"),
    createdAt: createdAt(),
  },
  (t) => [index("agent_activity_user_idx").on(t.userId, t.createdAt)],
);

/** Links to a button's form, for people without an account: their answers run the button's steps as its author. */
export const publicForms = sqliteTable(
  "public_forms",
  {
    token: text("token").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    blockId: text("block_id").notNull(),
    // Who made the link, or last approved its steps: the steps run with their rights.
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Fingerprint of the steps and questions that person approved (buttonConfigHash): changed since, the form is paused.
    configHash: text("config_hash"),
    // Same protection as public links: a password (argon2 hash) and an end date, both optional.
    passwordHash: text("password_hash"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("public_forms_block_unique").on(t.pageId, t.blockId)],
);

/** A database's public form: people without an account answer its questions, each answer making a row. */
export const databaseForms = sqliteTable("database_forms", {
  // One form per database.
  databaseId: text("database_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  // Questions, texts and thank-you page (DatabaseFormConfig).
  config: text("config", { mode: "json" }).notNull().$type<DatabaseFormConfig>(),
  // Off: the link says the form is closed.
  accepting: integer("accepting", { mode: "boolean" }).notNull().default(true),
  // Who made the form: rows are added with their rights.
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Answers received.
  responses: integer("responses").notNull().default(0),
  // Same protection as public links: a password (argon2 hash) and an end date, both optional.
  passwordHash: text("password_hash"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
});

/** A discussion on a page: about a passage (anchor) or the whole page. Its messages are in `comments`. */
export const commentThreads = sqliteTable(
  "comment_threads",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // Encoded Yjs relative positions (base64) of the passage's start and end; null for the whole page.
    anchorStart: text("anchor_start"),
    anchorEnd: text("anchor_end"),
    quote: text("quote").notNull().default(""),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    // Set when an app or AI agent resolved it with a token: its token's name.
    resolvedAgent: text("resolved_agent"),
    createdAt: createdAt(),
    // When it last changed, for the sync (sync.ts).
    syncClock: integer("sync_clock").notNull().default(0),
  },
  (t) => [index("comment_threads_page_idx").on(t.pageId)],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => commentThreads.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Plain text; `<@userId>` mentions someone.
    body: text("body").notNull(),
    // Set on a comment written by an app or AI agent with a token: its token's name.
    agent: text("agent"),
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    // When it last changed, for the sync (sync.ts).
    syncClock: integer("sync_clock").notNull().default(0),
  },
  (t) => [index("comments_thread_idx").on(t.threadId)],
);

/**
 * Words highlighted in an attached PDF (pdf.ts). Who may see or add them follows the page the file is attached to;
 * a highlight may start a comment thread on that page.
 */
export const pdfHighlights = sqliteTable(
  "pdf_highlights",
  {
    id: text("id").primaryKey(),
    attachmentId: text("attachment_id")
      .notNull()
      .references(() => attachments.id, { onDelete: "cascade" }),
    // Page of the file, from 1.
    page: integer("page").notNull(),
    // Fractions of the page's width and height.
    rects: text("rects", { mode: "json" }).$type<PdfRect[]>().notNull(),
    text: text("text").notNull(),
    color: text("color").$type<PdfHighlightColor>().notNull().default("yellow"),
    threadId: text("thread_id").references(() => commentThreads.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("pdf_highlights_attachment_idx").on(t.attachmentId), index("pdf_highlights_thread_idx").on(t.threadId)],
);

/** Someone was mentioned in a comment, or a thread they take part in got a reply. */
export const commentNotifications = sqliteTable(
  "comment_notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["mention", "reply"] }).notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("comment_notifications_user_idx").on(t.userId, t.createdAt), uniqueIndex("comment_notifications_unique").on(t.userId, t.commentId)],
);

/** "When this happens to a row of the database, run these steps" (see automations.ts). */
export const automations = sqliteTable(
  "automations",
  {
    id: text("id").primaryKey(),
    databaseId: text("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    trigger: text("trigger", { mode: "json" }).notNull(),
    steps: text("steps", { mode: "json" }).notNull(),
    // The steps run as this person, with their rights.
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("automations_database_idx").on(t.databaseId)],
);

export const automationRuns = sqliteTable(
  "automation_runs",
  {
    id: text("id").primaryKey(),
    automationId: text("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    rowId: text("row_id"),
    // For dates reached: "<row>:<date>", so that each date sets it off once.
    key: text("key"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("automation_runs_idx").on(t.automationId, t.createdAt), uniqueIndex("automation_runs_key_unique").on(t.automationId, t.key)],
);

/** A template that makes a new page or row on a schedule (see recurrences.ts). */
export const recurrences = sqliteTable("recurrences", {
  templateId: text("template_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  rule: text("rule", { mode: "json" }).notNull(),
  nextRunAt: integer("next_run_at", { mode: "timestamp_ms" }),
  lastRunAt: integer("last_run_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
  // New pages are made as this person, with their rights.
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

/** People mentioned in page content ("@Name"): one row per mention, which is also their notification. */
export const pageMentions = sqliteTable(
  "page_mentions",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // The id of the mention in the content.
    mentionId: text("mention_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    // The line it is on, as it was written.
    excerpt: text("excerpt").notNull().default(""),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("page_mentions_user_idx").on(t.userId, t.createdAt), uniqueIndex("page_mentions_unique").on(t.pageId, t.mentionId, t.userId)],
);

/** The schedule of automatic backups (one row, "default"), and how the last one went. */
export const backupSchedules = sqliteTable("backup_schedules", {
  id: text("id").primaryKey(),
  // BackupScheduleInput, without the WebDAV password.
  config: text("config", { mode: "json" }).notNull(),
  // The WebDAV password, encrypted with APP_SECRET.
  secret: text("secret"),
  nextRunAt: integer("next_run_at", { mode: "timestamp_ms" }),
  lastRunAt: integer("last_run_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
  lastName: text("last_name"),
  lastSize: integer("last_size"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Images people uploaded to use as page icons, shared by everyone on the server. Pages refer to one as "icon:<id>". */
export const customIcons = sqliteTable("custom_icons", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // The file's name in the "icons" folder of the data folder.
  file: text("file").notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** How the server sends e-mail (one row, "default"): SMTP or Resend. */
/** Searching photo libraries for page covers (one row, "default"). */
export const coverSearchSettings = sqliteTable("cover_search_settings", {
  id: text("id").primaryKey(),
  // { openverse, allowNonCommercial }.
  config: text("config", { mode: "json" }).notNull(),
  // API keys of Unsplash and Pexels, encrypted with APP_SECRET.
  unsplashKey: text("unsplash_key"),
  pexelsKey: text("pexels_key"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const mailSettings = sqliteTable("mail_settings", {
  id: text("id").primaryKey(),
  // MailSettingsInput, without the password or key.
  config: text("config", { mode: "json" }).notNull(),
  // The SMTP password or the Resend key, encrypted with APP_SECRET.
  secret: text("secret"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Links sent by "Forgot password", valid for an hour and once. */
export const passwordResets = sqliteTable(
  "password_resets",
  {
    // SHA-256 of the token in the link.
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

export const ssoSettings = sqliteTable("sso_settings", {
  id: text("id").primaryKey(),
  // SsoSettingsInput, without the client secret.
  config: text("config", { mode: "json" }).notNull(),
  // The client secret, encrypted with APP_SECRET.
  secret: text("secret"),
  // SHA-256 of the SCIM token, or null when SCIM is off.
  scimTokenHash: text("scim_token_hash"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Choices administrators make for the whole server (one row, "default"): see InstanceSettings. */
export const instanceSettings = sqliteTable("instance_settings", {
  id: text("id").primaryKey(),
  config: text("config", { mode: "json" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * What changed, in order, for the desktop app's sync (see sync.ts). Filled by SQLite triggers (migration 0034), so
 * every way of changing data is recorded. `origin` is the peer whose changes were being applied, if any.
 */
export const syncChanges = sqliteTable(
  "sync_changes",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    entity: text("entity", { enum: ["page", "property", "view", "attachment", "thread", "comment"] }).notNull(),
    entityId: text("entity_id").notNull(),
    workspaceId: text("workspace_id"),
    deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
    origin: text("origin"),
    at: integer("at").notNull(),
  },
  (t) => [index("sync_changes_ws_idx").on(t.workspaceId, t.seq), index("sync_changes_entity_idx").on(t.entityId)],
);

/** Read by the sync triggers: `applying` holds the peer whose changes are being written, while they are. */
export const syncState = sqliteTable("sync_state", {
  key: text("key").primaryKey(),
  value: text("value"),
});

/** Desktop app, local mode: a space kept in sync with a space of a Nootion server. */
export const syncLinks = sqliteTable("sync_links", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  serverUrl: text("server_url").notNull(),
  clientId: text("client_id").notNull(),
  /** Encrypted with APP_SECRET (secrets.ts). */
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  accessExpiresAt: integer("access_expires_at", { mode: "timestamp_ms" }).notNull(),
  /** This peer's id, sent with each push so its own changes aren't sent back. */
  peerId: text("peer_id").notNull(),
  /** The account here that made the link, and its account on the server: the same person (authors of comments…). */
  userId: text("user_id"),
  remoteUserId: text("remote_user_id"),
  /** Last change of the server already pulled, and last local change already pushed. */
  pulledSeq: integer("pulled_seq").notNull().default(0),
  pushedSeq: integer("pushed_seq").notNull().default(0),
  lastSyncAt: integer("last_sync_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

/** Rows whose cells_text must be computed again (their cells or their database's columns changed): filled by triggers. */
export const searchStale = sqliteTable("search_stale", {
  pageId: text("page_id").primaryKey(),
});

/** A search with its filters, saved under a name by a user. */
export const savedSearches = sqliteTable(
  "saved_searches",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    query: text("query").notNull().default(""),
    filters: text("filters", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("saved_searches_user_idx").on(t.userId)],
);

/**
 * The to-dos written in pages, one row per to-do in the order of its page ("Tasks"). Derived from the content: rebuilt
 * for a page each time its content changes (see tasks.ts), except `checkedAt`, carried over from the previous rows.
 */
export const pageTasks = sqliteTable(
  "page_tasks",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // Its rank among the to-dos of the page.
    position: integer("position").notNull(),
    blockId: text("block_id"),
    // Its line, without its date.
    text: text("text").notNull().default(""),
    checked: integer("checked", { mode: "boolean" }).notNull().default(false),
    // The first date written in its line.
    date: text("date"),
    // The people it mentions.
    mentions: text("mentions", { mode: "json" }).$type<string[]>().notNull().default([]),
    repeat: text("repeat"),
    // When it was seen checked (null when it was already checked when first seen).
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.position] }), index("page_tasks_checked_idx").on(t.checked, t.checkedAt)],
);

/** Pages whose to-dos must be read again (their content changed): filled by triggers. */
export const pageTasksStale = sqliteTable("page_tasks_stale", {
  pageId: text("page_id").primaryKey(),
});

/**
 * The activity log for administrators (audit.ts): who signed in, shared, published, exported, deleted, or changed a
 * role or a setting. Only ever added to, and emptied by age. The person's name and the target's label are copied so
 * that a line still reads after they are gone; no page content is kept.
 */
export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    createdAt: createdAt(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    actorEmail: text("actor_email"),
    // What was done, e.g. "auth.login", "page.shared", "settings.changed" (AUDIT_ACTIONS).
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    details: text("details", { mode: "json" }).$type<Record<string, unknown>>(),
    ip: text("ip"),
  },
  (t) => [
    index("audit_events_created_idx").on(t.createdAt),
    index("audit_events_actor_idx").on(t.actorId, t.createdAt),
    index("audit_events_action_idx").on(t.action, t.createdAt),
  ],
);

/**
 * Templates administrators share with the whole server (gallery.ts): a copy of a template page, or of a template
 * file, offered in every space's template gallery whoever can read the page it came from.
 */
export const serverTemplates = sqliteTable("server_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  icon: text("icon"),
  // The template itself, as in a .nootion-template.json file (TemplateFile).
  data: text("data", { mode: "json" }).notNull(),
  // What it holds, for the gallery's cards (GalleryTemplate["contents"]), so that listing doesn't read every copy.
  contents: text("contents", { mode: "json" }).$type<unknown[]>().notNull(),
  // The template page it was shared from: sharing it again updates this copy. Null for an imported file.
  sourcePageId: text("source_page_id"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * Blocks that got a new id because another page had the same one (copies made before copies got their own ids):
 * links to the old id in this page lead to the new one.
 */
export const blockRenames = sqliteTable(
  "block_renames",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    oldId: text("old_id").notNull(),
    newId: text("new_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.oldId] })],
);

/** One-off work left to do on the content, once the server starts ("block-ids": give copied blocks their own ids). */
export const contentChores = sqliteTable("content_chores", {
  name: text("name").primaryKey(),
});

/** Which page holds each block that has an id (links to blocks find it here): filled from the content (block-links.ts). */
export const blockPlaces = sqliteTable(
  "block_places",
  {
    blockId: text("block_id").notNull(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.blockId, t.pageId] }), index("block_places_page_idx").on(t.pageId)],
);

/** The blocks a page cites (references, and text links to "#block-…"), and how many times. */
export const blockCitations = sqliteTable(
  "block_citations",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    targetId: text("target_id").notNull(),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.targetId] }), index("block_citations_target_idx").on(t.targetId)],
);

/** Pages whose blocks and citations to read again: filled by triggers, whatever wrote their content. */
export const blockIndexStale = sqliteTable("block_index_stale", {
  pageId: text("page_id").primaryKey(),
});
