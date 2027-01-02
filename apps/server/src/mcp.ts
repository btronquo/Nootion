import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import {
  FILTER_OPERATORS,
  FILTER_OPERATORS_BY_KIND,
  OPTION_COLORS,
  SEARCH_KINDS,
  STATUS_GROUPS,
  filterKind,
  hasOptions,
  uniqueIdText,
  type BlockSearchResult,
  type CellValue,
  type CommentThread,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type PageVersion,
  type RelatedRow,
  type SelectOption,
  type TrashedPage,
  type ViewConfig,
  type ViewFilter,
  type WorkspaceSummary,
} from "@nootion/shared";
import { findTokenUser, type TokenScope } from "./api-tokens.js";
import { fileBlock } from "./html-in.js";

const VERSION = "1.8.0";

const INSTRUCTIONS = `Nootion is a self-hosted notes and databases app, like Notion. Content is organised in spaces; a space holds a tree of pages.
A page can be a plain page, a database (a table whose rows are pages with cell values) or a database row.
whoami tells who you act as: your user id fills a person column or the author filter of search.
Find things with search or list_pages, read pages as Markdown with read_page, and query databases with query_database.
Columns and select options are named by their names. Changes show at once to people who have the page open, and each version you write is kept in the page's history, marked with your name.
Prefer append_to_page to add to a page; replace_page_content rewrites all of it.
attach_file adds a file (a screenshot, a PDF, a sound…) to a page, shown at its end unless you place it yourself with the url it returns.
To undo a mistake: list_trash and restore_page bring back a page moved to the trash; list_page_history, read_page with a versionId and restore_page_version put back an earlier version of a page (the current one stays in its history).
Reshape a database with add_column and update_column (renaming a column or adding options keeps every value), and its views with create_view, update_view and delete_view; get_database shows both. duplicate_row copies a row, move_database_row reorders rows.
Deleting a column (delete_column), changing its type or removing options (update_column) can erase cell values for good: the tool then refuses and says how many would be lost. Ask your user before calling it again with confirm: true; never confirm on your own.
Cite a block of another page with find_blocks then add_block_reference: the reference shows the block's text as it is now.
People review pages with comments: list_comments reads them, add_comment comments or replies (marked as written by you, not by your user). Resolve a comment with resolve_comment only when your user asks you to: otherwise reply to say what you changed and leave it to them.`;

/** An error to show the agent: what the API answered. */
class ApiError extends Error {}

type Call = (<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown) => Promise<T>) & {
  /** Sends a file as a form upload (multipart/form-data, in a field "file"), as the app does. */
  upload: <T>(url: string, file: { filename: string; mimeType: string; data: Buffer }) => Promise<T>;
};

/** Calls the API as the token's user: the same checks, limits and logs as any request made with the token. */
function apiCaller(app: FastifyInstance, req: FastifyRequest): Call {
  const send = async <T>(method: string, url: string, contentType: string | undefined, payload: string | Buffer | undefined): Promise<T> => {
    const res = await app.inject({
      method: method as "POST",
      url: `/api${url}`,
      headers: {
        authorization: req.headers.authorization!,
        ...(req.headers["accept-language"] ? { "accept-language": req.headers["accept-language"] } : {}),
        ...(contentType ? { "content-type": contentType } : {}),
      },
      ...(payload === undefined ? {} : { payload }),
    });
    let json: { message?: string; error?: string } = {};
    try {
      json = res.body ? JSON.parse(res.body) : {};
    } catch {
      // Not JSON (a proxy's page…): the status says enough.
    }
    if (res.statusCode >= 400) throw new ApiError(json.message ?? json.error ?? `HTTP ${res.statusCode}`);
    return json as T;
  };
  const call = (async (method, url, body) =>
    send(method, url, body === undefined ? undefined : "application/json", body === undefined ? undefined : JSON.stringify(body))) as Call;
  call.upload = (url, file) => {
    const boundary = `----nootion-${randomUUID()}`;
    // Quotes and line breaks can't be written in the header: the server would read another name.
    const name = file.filename.replace(/["\\\r\n]/g, "_");
    const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`;
    const payload = Buffer.concat([Buffer.from(head, "utf8"), file.data, Buffer.from(`\r\n--${boundary}--\r\n`, "utf8")]);
    return send("POST", url, `multipart/form-data; boundary=${boundary}`, payload);
  };
  return call;
}

/** Types of the files an agent sends most, by extension, when it doesn't name one. */
const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
  flac: "audio/flac",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/**
 * The bytes of a file sent as base64, or as a data: URL ("data:image/png;base64,…") whose type is kept. Null when it
 * isn't base64.
 */
export function decodeFileContent(content: string): { data: Buffer; mimeType: string | null } | null {
  const url = /^data:([\w.+-]+\/[\w.+-]+)?(?:;[\w-]+=[^;,]*)*;base64,/i.exec(content);
  const b64 = (url ? content.slice(url[0].length) : content).replace(/\s+/g, "");
  if (!b64 || !/^[A-Za-z0-9+/_-]*={0,2}$/.test(b64)) return null;
  const data = Buffer.from(b64, /[-_]/.test(b64) ? "base64url" : "base64");
  return data.length ? { data, mimeType: url?.[1]?.toLowerCase() ?? null } : null;
}

/** The type of an attached file: as given, else as its data: URL says, else guessed from its extension. */
export function attachedMimeType(given: string | undefined, fromUrl: string | null, filename: string): string {
  const named = given?.trim().toLowerCase();
  if (named && named !== "application/octet-stream") return named;
  if (fromUrl && fromUrl !== "application/octet-stream") return fromUrl;
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  return (ext && MIME_TYPES[ext]) || "application/octet-stream";
}

/** Markdown that shows an attached file: an image as an image, anything else as a link. */
const fileMarkdown = (a: { filename: string; mimeType: string; url: string }) =>
  `${a.mimeType.startsWith("image/") ? "!" : ""}[${a.filename.replace(/[[\]\\]/g, "\\$&")}](${a.url})`;

const text = (value: string): CallToolResult => ({ content: [{ type: "text", text: value }] });
const json = (value: unknown): CallToolResult => text(JSON.stringify(value, null, 1));

/** Cell values keyed by column name, with option, people and row names instead of ids. */
function readable(properties: DatabaseProperty[], values: Record<string, CellValue>, people: Record<string, string>, related: Record<string, RelatedRow>) {
  const out: Record<string, unknown> = {};
  for (const p of properties) {
    const v = values[p.id];
    if (v === null || v === undefined || (Array.isArray(v) && !v.length)) continue;
    const option = (id: string) => p.config.options?.find((o) => o.id === id)?.name ?? id;
    switch (p.type) {
      case "select":
      case "status":
        out[p.name] = option(String(v));
        break;
      case "multi_select":
        out[p.name] = (v as string[]).map(option);
        break;
      case "unique_id":
        out[p.name] = uniqueIdText(p, v);
        break;
      case "person":
      case "created_by":
      case "last_edited_by":
        out[p.name] = (Array.isArray(v) ? (v as string[]) : [v as string]).map((id) => people[id] ?? id);
        break;
      case "relation":
        out[p.name] = (v as string[]).map((id) => ({ id, title: related[id]?.title ?? null }));
        break;
      case "file":
        out[p.name] = (v as { name: string }[]).map((f) => f.name);
        break;
      default:
        out[p.name] = v;
    }
  }
  return out;
}

const columns = (properties: DatabaseProperty[]) =>
  properties.map((p) => ({ id: p.id, name: p.name, type: p.type, ...(p.config.options ? { options: p.config.options.map((o) => o.name) } : {}) }));

interface DatabaseAnswer {
  database: { id: string; title: string; locked: boolean; properties: DatabaseProperty[]; views: DatabaseViewInfo[]; rows: unknown[] };
}

/** A column named by the agent: by its name (any case) or its id. */
function findColumn(properties: DatabaseProperty[], key: string): DatabaseProperty {
  const found = properties.find((p) => p.id === key) ?? properties.find((p) => p.name.toLowerCase() === key.trim().toLowerCase());
  if (!found) throw new ApiError(`No column "${key}": the columns are ${properties.map((p) => `"${p.name}"`).join(", ")}.`);
  return found;
}

/** Refuses a column name another column already has: columns are named by their names. */
function assertFreeName(properties: DatabaseProperty[], name: string, except?: string) {
  const taken = properties.find((p) => p.id !== except && p.name.toLowerCase() === name.trim().toLowerCase());
  if (taken) throw new ApiError(`There is already a column "${taken.name}": give another name.`);
}

/** An option of a column named by the agent: by its name (any case) or its id. */
function findOption(prop: DatabaseProperty, key: string): SelectOption {
  const options = prop.config.options ?? [];
  const found = options.find((o) => o.id === key) ?? options.find((o) => o.name.toLowerCase() === key.trim().toLowerCase());
  if (!found) throw new ApiError(`"${prop.name}" has no option "${key}": its options are ${options.map((o) => `"${o.name}"`).join(", ") || "none"}.`);
  return found;
}

const optionInput = z.union([
  z.string().trim().min(1).max(100),
  z.object({
    name: z.string().trim().min(1).max(100),
    color: z.enum(OPTION_COLORS).optional(),
    group: z.enum(STATUS_GROUPS).optional().describe("Status columns: the category (todo, in_progress, done); todo by default."),
  }),
]);

/** New options, with ids of their own and, unless given, colours following the ones the column already has. */
function newOptions(given: z.infer<typeof optionInput>[], existing: SelectOption[]): SelectOption[] {
  const names = new Set(existing.map((o) => o.name.toLowerCase()));
  return given.map((o, i) => {
    const option = typeof o === "string" ? { name: o } : o;
    if (names.has(option.name.toLowerCase())) throw new ApiError(`There is already an option "${option.name}".`);
    names.add(option.name.toLowerCase());
    return {
      id: randomUUID().slice(0, 8),
      name: option.name,
      color: option.color ?? OPTION_COLORS[(existing.length + i + 1) % OPTION_COLORS.length]!,
      ...("group" in option && option.group ? { group: option.group } : {}),
    };
  });
}

/** The column types an agent can create or turn a column into. */
const COLUMN_TYPES = [
  "text",
  "number",
  "currency",
  "percent",
  "checkbox",
  "date",
  "select",
  "multi_select",
  "status",
  "person",
  "url",
  "email",
  "phone",
  "file",
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
  "unique_id",
  "formula",
] as const;

const viewFilterInput = z.object({
  column: z.string().min(1).describe("Column name."),
  operator: z
    .enum(FILTER_OPERATORS)
    .describe(
      "text: contains, not_contains, is, is_not, starts_with, ends_with; number: eq, neq, gt, lt, gte, lte; date: is, before, after, on_or_before, on_or_after, between, within; checkbox: checked, unchecked; select, status: is, is_not; multi-select, person, relation: contains, not_contains; any: is_empty, is_not_empty.",
    ),
  value: z
    .union([z.string().max(500), z.number()])
    .nullable()
    .optional()
    .describe(
      "Text, number, option name, a date (2026-11-15, today, tomorrow, one_week_ago…), between: 2026-11-01/2026-11-30; within (relative to today): this:week, this:month, past:7:day, next:2:week…; person: a user id or me; relation: a row id.",
    ),
});

/** A view's settings that an agent can give, by column and option names. */
const viewSettings = {
  filters: z
    .array(viewFilterInput)
    .max(50)
    .optional()
    .describe("The rows the view shows. Replaces the view's filters, the quick filters above its rows included; [] shows every row."),
  filterMode: z.enum(["and", "or"]).optional().describe("and (default): rows match every filter; or: at least one."),
  sorts: z
    .array(z.object({ column: z.string().min(1), direction: z.enum(["asc", "desc"]) }))
    .max(20)
    .optional()
    .describe("The first sort decides, the next ones break ties; [] keeps the rows in their own order."),
  groupBy: z.string().nullable().optional().describe("The column whose values split the rows into groups (a board's columns); null for none."),
  dateColumn: z.string().nullable().optional().describe("Calendar and timeline: the date column rows are placed on; null for the first one."),
  hiddenColumns: z.array(z.string()).max(500).optional().describe("The columns the view hides (the others are shown); [] shows them all."),
};
type ViewSettings = { [K in keyof typeof viewSettings]?: z.infer<(typeof viewSettings)[K]> };

/** A view's config with the settings given, named columns and options turned into ids. */
function viewConfig(properties: DatabaseProperty[], base: ViewConfig, s: ViewSettings): ViewConfig {
  const config: ViewConfig = structuredClone(base);
  if (s.filters) {
    config.filters = s.filters.map((f): ViewFilter => {
      const p = findColumn(properties, f.column);
      // Computed columns filter as what they produce, which only their rows tell.
      if (p.type !== "formula" && p.type !== "rollup" && !FILTER_OPERATORS_BY_KIND[filterKind(p, { rows: [] })].includes(f.operator)) {
        throw new ApiError(`"${f.operator}" doesn't apply to "${p.name}" (${p.type}): use ${FILTER_OPERATORS_BY_KIND[filterKind(p, { rows: [] })].join(", ")}.`);
      }
      const value = hasOptions(p.type) && typeof f.value === "string" ? findOption(p, f.value).id : f.value;
      return { propertyId: p.id, operator: f.operator, ...(value !== undefined ? { value } : {}) };
    });
    config.simpleFilters = [];
  }
  if (s.filterMode) config.filterMode = s.filterMode;
  if (s.sorts) config.sorts = s.sorts.map((x) => ({ propertyId: findColumn(properties, x.column).id, direction: x.direction }));
  if (s.groupBy !== undefined) config.groupBy = s.groupBy === null ? null : findColumn(properties, s.groupBy).id;
  if (s.dateColumn !== undefined) {
    const p = s.dateColumn === null ? null : findColumn(properties, s.dateColumn);
    if (p && !["date", "created_time", "last_edited_time"].includes(p.type)) throw new ApiError(`"${p.name}" is not a date column.`);
    config.dateProperty = p?.id ?? null;
  }
  if (s.hiddenColumns) {
    const hidden = new Set(s.hiddenColumns.map((c) => findColumn(properties, c).id));
    const cols = (config.columns ?? []).map((c) => ({ ...c, hidden: hidden.has(c.propertyId) }));
    for (const id of hidden) if (!cols.some((c) => c.propertyId === id)) cols.push({ propertyId: id, hidden: true });
    config.columns = cols;
  }
  return config;
}

/** A view as an agent reads it: its settings by column and option names. */
function viewForAgent(properties: DatabaseProperty[], v: DatabaseViewInfo) {
  const c = v.config ?? {};
  const prop = (id: string) => properties.find((p) => p.id === id);
  const name = (id: string) => prop(id)?.name ?? id;
  const filter = (f: ViewFilter) => {
    const p = prop(f.propertyId);
    const value = p && hasOptions(p.type) && typeof f.value === "string" ? (p.config.options?.find((o) => o.id === f.value)?.name ?? f.value) : f.value;
    return { column: name(f.propertyId), operator: f.operator, ...(value !== undefined && value !== null ? { value } : {}) };
  };
  const hidden = (c.columns ?? []).filter((x) => x.hidden && prop(x.propertyId)).map((x) => name(x.propertyId));
  return {
    id: v.id,
    name: v.name,
    type: v.type,
    ...(c.filters?.length ? { filters: c.filters.map(filter), ...(c.filterMode === "or" ? { filterMode: "or" } : {}) } : {}),
    // The filters shown as chips above the rows: always all of them, besides the filters above.
    ...(c.simpleFilters?.length ? { quickFilters: c.simpleFilters.map(filter) } : {}),
    ...(c.sorts?.length ? { sorts: c.sorts.map((x) => ({ column: name(x.propertyId), direction: x.direction })) } : {}),
    ...(c.groupBy ? { groupBy: name(c.groupBy) } : {}),
    ...(c.dateProperty ? { dateColumn: name(c.dateProperty) } : {}),
    ...(hidden.length ? { hiddenColumns: hidden } : {}),
    // A tab showing another database: its settings name that database's columns.
    ...(v.source ? { dataSource: { databaseId: v.source.id, title: v.source.title } } : {}),
  };
}

/** The columns a view's settings name: those of the database it shows (another data source, or its own). */
async function viewProperties(get: (id: string) => Promise<{ properties: DatabaseProperty[] }>, own: DatabaseProperty[], v: Pick<DatabaseViewInfo, "source">) {
  return v.source ? (await get(v.source.id)).properties : own;
}

/** Each view as an agent reads it, tabs of other data sources by the columns of the database they show. */
async function viewsForAgent(get: (id: string) => Promise<{ properties: DatabaseProperty[] }>, database: { properties: DatabaseProperty[]; views: DatabaseViewInfo[] }) {
  const cache = new Map<string, Promise<{ properties: DatabaseProperty[] }>>();
  const cached = (id: string) => cache.get(id) ?? cache.set(id, get(id)).get(id)!;
  return Promise.all(database.views.map(async (v) => viewForAgent(await viewProperties(cached, database.properties, v), v)));
}
interface QueryAnswer {
  properties: DatabaseProperty[];
  rows: { id: string; title: string; values: Record<string, CellValue>; createdAt: string; updatedAt: string }[];
  total: number;
  nextCursor: string | null;
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
}
interface RowAnswer {
  properties: DatabaseProperty[];
  row: { id: string; title: string; values: Record<string, CellValue> };
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
}

const id = (what: string) => z.string().min(1).describe(`The ${what}'s id.`);
const markdown = z
  .string()
  .max(2_000_000)
  .describe(
    "Content in Markdown: headings, lists, to-dos (- [ ]), quotes, code, tables, links, images, equations ($x^2$), callouts (> [!note] text, > [!warning] text, or > 💡 text), toggles (<details><summary>Title</summary> … </details>), ==highlight== and <u>underline</u>.",
  );
const content = z
  .record(z.string(), z.unknown())
  .describe(
    'Instead of markdown, for what Markdown can\'t say (colours, columns, mentions, dates…): the editor\'s JSON, a ProseMirror document {"type": "doc", "content": [...]}. Read a page with read_page and format "json" to see how its blocks are written.',
  );
const cellValues = z
  .record(z.string(), z.unknown())
  .describe(
    'Cell values by column name: text, number, true/false, a date as {"start": "2026-11-15"} or {"start": "2026-11-15T09:00"}, an option name for a select or a status, a list of names for a multi-select, user ids for a person, row ids for a relation; null empties a cell.',
  );
const filterSchema = z.object({
  column: z.string().describe("Column name."),
  operator: z
    .string()
    .describe(
      "text: contains, not_contains, is, is_not, starts_with, ends_with; number: eq, neq, gt, lt, gte, lte; date: is, before, after, on_or_before, on_or_after, between, within; checkbox: checked, unchecked; select: is, is_not; multi-select, person, relation: contains, not_contains; any: is_empty, is_not_empty.",
    ),
  value: z
    .unknown()
    .optional()
    .describe(
      "Text, number, option name, a date (2026-11-15, today, tomorrow, one_week_ago…), between: 2026-11-01/2026-11-30; within (relative to today): this:week, this:month, past:7:day, next:2:week…; person: a user id or me.",
    ),
});

/** A comment thread as an agent reads it: who wrote what, and which app or agent did it for them. */
function threadForAgent(th: CommentThread) {
  return {
    id: th.id,
    ...(th.quote ? { quote: th.quote } : {}),
    ...(th.pdf ? { pdf: true } : {}),
    ...(th.resolvedAt ? { resolved: { at: th.resolvedAt, by: th.resolvedByName, ...(th.resolvedByAgent ? { agent: th.resolvedByAgent } : {}) } } : {}),
    comments: th.comments.map((c) => ({
      id: c.id,
      author: c.authorName,
      authorId: c.authorId,
      ...(c.agent ? { agent: c.agent } : {}),
      at: c.createdAt,
      ...(c.editedAt ? { edited: c.editedAt } : {}),
      text: c.body,
    })),
  };
}

/** The body of a content request: the Markdown, or else the editor's JSON. */
function contentBody(md: string | undefined, doc: Record<string, unknown> | undefined) {
  if (md !== undefined) return { markdown: md };
  if (doc !== undefined) return { content: doc };
  throw new ApiError("Give the content as markdown, or as content (the editor's JSON).");
}

/** The tools a token gets: reading always, writing unless it is read-only. */
function buildServer(call: Call, scope: TokenScope): McpServer {
  const server = new McpServer({ name: "nootion", version: VERSION }, { instructions: INSTRUCTIONS });
  const read: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
  const write: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  const tool = <A extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; inputSchema: A; annotations: ToolAnnotations },
    run: (args: z.infer<z.ZodObject<A>>) => Promise<CallToolResult>,
  ) =>
    server.registerTool(name, config, (async (args: z.infer<z.ZodObject<A>>) => {
      try {
        return await run(args);
      } catch (err) {
        if (err instanceof ApiError) return { isError: true, content: [{ type: "text", text: err.message }] };
        throw err;
      }
    }) as never);

  tool(
    "search",
    {
      title: "Search",
      description:
        "Searches page titles, page content, the values of database rows (\"Customer: Dupont\") and attached files (PDFs, scans) in the spaces this connection can reach. " +
        "Filters narrow the results; with filters and no query, lists the most recently changed pages that match them.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Words to find; every word must appear, the last one may be unfinished."),
        space_id: z.string().optional().describe("Only in this space (see list_spaces)."),
        kind: z.enum(SEARCH_KINDS).optional().describe("Only pages, databases, database rows or attached files."),
        database_id: z.string().optional().describe("Only rows of this database."),
        author_id: z.string().optional().describe("Only pages created (files: added) by this person: a user id (yours: see whoami)."),
        edited_since: z
          .string()
          .regex(/^(\d{1,4}d|\d{4}-\d{2}-\d{2})$/)
          .optional()
          .describe('Only pages changed since a number of days ("7d") or a date ("2026-01-31").'),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: read,
    },
    async ({ query, space_id, kind, database_id, author_id, edited_since, limit }) => {
      const params = new URLSearchParams({ q: query ?? "", limit: String(limit ?? 20) });
      const filters = { workspaceId: space_id, kind, databaseId: database_id, authorId: author_id, editedSince: edited_since };
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      return json((await call<{ results: unknown[] }>("GET", `/search?${params}`)).results);
    },
  );

  tool(
    "whoami",
    {
      title: "Who am I",
      description:
        "The user this connection acts as (pages it writes are marked with their name): id, name, e-mail and role, and what the connection may do: the spaces it reaches and whether it is read-only.",
      inputSchema: {},
      annotations: read,
    },
    async () => {
      const { user } = await call<{ user: { id: string; name: string; email: string; role: string } }>("GET", "/auth/me");
      return json({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        connection: { name: scope.name, spaceIds: scope.workspaceIds, readOnly: scope.readOnly },
      });
    },
  );

  tool(
    "list_spaces",
    { title: "List spaces", description: "The spaces this connection can reach, with your role in each.", inputSchema: {}, annotations: read },
    async () => {
      const { workspaces } = await call<{ workspaces: WorkspaceSummary[] }>("GET", "/workspaces");
      return json(workspaces.map((w) => ({ id: w.id, name: w.kind === "personal" ? "Personal space" : w.name, kind: w.kind, role: w.role })));
    },
  );

  tool(
    "list_pages",
    {
      title: "List pages",
      description:
        "Every page and database of a space, as a tree (parentId null at the root), with fullWidth and locked when set. Database rows are not listed: use query_database.",
      inputSchema: { spaceId: id("space") },
      annotations: read,
    },
    async ({ spaceId }) => {
      const { pages } = await call<{
        pages: { id: string; parentId: string | null; kind: string; title: string; icon: string | null; fullWidth: boolean; locked: boolean }[];
      }>("GET", `/workspaces/${encodeURIComponent(spaceId)}/pages`);
      return json(
        pages.map((p) => ({
          id: p.id,
          parentId: p.parentId,
          kind: p.kind,
          title: p.title,
          ...(p.icon ? { icon: p.icon } : {}),
          ...(p.fullWidth ? { fullWidth: true } : {}),
          ...(p.locked ? { locked: true } : {}),
        })),
      );
    },
  );

  tool(
    "read_page",
    {
      title: "Read a page",
      description:
        "A page's title, place and content as Markdown (or as the editor's JSON). For a database row, also its cell values. For a database, use get_database and query_database.",
      inputSchema: {
        pageId: id("page"),
        format: z.enum(["markdown", "json"]).optional().describe("json: the content as the editor's JSON, as the content argument of the writing tools takes it."),
        versionId: z.string().min(1).optional().describe("Read this earlier version of the page instead (see list_page_history)."),
      },
      annotations: read,
    },
    async ({ pageId, format, versionId }) => {
      const pid = encodeURIComponent(pageId);
      const { page } = await call<{
        page: { id: string; kind: string; title: string; parentId: string | null; breadcrumb: { title: string }[]; updatedAt: string };
      }>("GET", `/pages/${pid}`);
      if (page.kind === "database") return text(`"${page.title}" is a database: use get_database and query_database with id ${page.id}.`);
      if (versionId) {
        const version = await call<{ title: string; markdown: string; content: unknown; createdAt: string }>(
          "GET",
          `/pages/${pid}/history/${encodeURIComponent(versionId)}`,
        );
        const head = { id: page.id, title: version.title, kind: page.kind, versionId, versionCreatedAt: version.createdAt };
        return text(`${JSON.stringify(head, null, 1)}\n\n${format === "json" ? JSON.stringify(version.content) : version.markdown}`);
      }
      const body = await call<{ markdown: string; content: unknown }>("GET", `/pages/${pid}/content`);
      const head: Record<string, unknown> = {
        id: page.id,
        title: page.title,
        kind: page.kind,
        path: page.breadcrumb.map((b) => b.title).join(" / "),
        updatedAt: page.updatedAt,
      };
      if (page.kind === "row" && page.parentId) {
        // The row on its own: a query only returns a page of rows, and this one may be past it.
        const r = await call<RowAnswer>("GET", `/databases/${encodeURIComponent(page.parentId)}/rows/${pid}`);
        head.databaseId = page.parentId;
        head.values = readable(r.properties, r.row.values, r.people, r.related);
      }
      return text(`${JSON.stringify(head, null, 1)}\n\n${format === "json" ? JSON.stringify(body.content) : body.markdown}`);
    },
  );

  tool(
    "list_page_history",
    {
      title: "Page history",
      description:
        "The saved versions of a page or database row, latest first: when, its title then, who changed it since the version before, " +
        "the app or agent that wrote it (agent) and, for a restored version, when the version it puts back was made (restoredFrom). " +
        "Read one with read_page and its versionId; put one back with restore_page_version.",
      inputSchema: { pageId: id("page"), limit: z.number().int().min(1).max(100).optional().describe("At most this many versions (default 30).") },
      annotations: read,
    },
    async ({ pageId, limit }) => {
      const { versions } = await call<{ versions: PageVersion[] }>("GET", `/pages/${encodeURIComponent(pageId)}/history`);
      return json({
        total: versions.length,
        versions: versions.slice(0, limit ?? 30).map((v) => ({
          id: v.id,
          createdAt: v.createdAt,
          title: v.title,
          ...(v.authors.length ? { authors: v.authors.map((a) => a.name) } : {}),
          ...(v.agent ? { agent: v.agent } : {}),
          ...(v.restoredFrom ? { restoredFrom: v.restoredFrom } : {}),
        })),
      });
    },
  );

  tool(
    "list_comments",
    {
      title: "Read comments",
      description:
        "The comment threads of a page or database row, the open ones first: what each is about (quote, the passage commented on; empty for the whole page), " +
        "and its comments in order with their author, the app or agent that wrote it for them (agent: you, or another one) and when. " +
        "In a comment, <@userId> mentions someone. Reply with add_comment and the thread's id.",
      inputSchema: {
        pageId: id("page"),
        includeResolved: z.boolean().optional().describe("Also the resolved threads (default: only the open ones)."),
      },
      annotations: read,
    },
    async ({ pageId, includeResolved }) => {
      const { threads } = await call<{ threads: CommentThread[] }>("GET", `/pages/${encodeURIComponent(pageId)}/comments`);
      const shown = threads.filter((th) => includeResolved || !th.resolvedAt);
      return json({
        open: threads.filter((th) => !th.resolvedAt).length,
        resolved: threads.length - threads.filter((th) => !th.resolvedAt).length,
        threads: shown.map(threadForAgent),
      });
    },
  );

  tool("list_databases", { title: "List databases", description: "The databases this connection can read.", inputSchema: {}, annotations: read }, async () =>
    json((await call<{ databases: unknown[] }>("GET", "/databases")).databases),
  );

  tool(
    "get_database",
    {
      title: "Get a database",
      description:
        "A database's columns (name, type, select options), its views with their filters, sorts, grouping and hidden columns, and how many rows it has. " +
        "A view with dataSource shows the rows of another database among this one's tabs: its settings name that database's columns. " +
        "locked: its columns and views can't be changed (its rows still can).",
      inputSchema: { databaseId: id("database") },
      annotations: read,
    },
    async ({ databaseId }) => {
      const get = async (id: string) => (await call<DatabaseAnswer>("GET", `/databases/${encodeURIComponent(id)}`)).database;
      const database = await get(databaseId);
      return json({
        id: database.id,
        title: database.title,
        ...(database.locked ? { locked: true } : {}),
        columns: columns(database.properties),
        views: await viewsForAgent(get, database),
        rowCount: database.rows.length,
      });
    },
  );

  tool(
    "query_database",
    {
      title: "Query a database",
      description: "Rows of a database, filtered and sorted, with their cell values by column name. Returns nextCursor while more rows remain.",
      inputSchema: {
        databaseId: id("database"),
        filters: z.array(filterSchema).max(20).optional(),
        filterMode: z.enum(["and", "or"]).optional(),
        sorts: z
          .array(z.object({ column: z.string(), direction: z.enum(["asc", "desc"]) }))
          .max(5)
          .optional(),
        viewId: z.string().optional().describe("Use a view's filters and sorts instead."),
        limit: z.number().int().min(1).max(200).optional(),
        cursor: z.string().optional(),
      },
      annotations: read,
    },
    async ({ databaseId, filters, filterMode, sorts, viewId, limit, cursor }) => {
      const res = await call<QueryAnswer>("POST", `/databases/${encodeURIComponent(databaseId)}/query`, {
        ...(filters ? { filters: filters.map((f) => ({ propertyId: f.column, operator: f.operator, value: f.value ?? null })) } : {}),
        ...(filterMode ? { filterMode } : {}),
        ...(sorts ? { sorts: sorts.map((s) => ({ propertyId: s.column, direction: s.direction })) } : {}),
        ...(viewId ? { viewId } : {}),
        limit: limit ?? 50,
        ...(cursor ? { cursor } : {}),
      });
      return json({
        total: res.total,
        nextCursor: res.nextCursor,
        rows: res.rows.map((r) => ({ id: r.id, title: r.title, values: readable(res.properties, r.values, res.people, res.related), updatedAt: r.updatedAt })),
      });
    },
  );

  if (scope.readOnly) return server;

  tool(
    "create_page",
    {
      title: "Create a page",
      description: "Creates a page at the root of a space or inside another page, with its content in Markdown.",
      inputSchema: {
        spaceId: id("space"),
        parentId: z.string().nullable().optional().describe("The parent page's id; none for the root of the space."),
        title: z.string().max(500),
        icon: z.string().max(16).optional().describe("An emoji."),
        fullWidth: z.boolean().optional().describe("Use the whole window width; by default, as you chose in My account › Appearance."),
        markdown: markdown.optional(),
        content: content.optional(),
      },
      annotations: write,
    },
    async ({ spaceId, parentId, title, icon, fullWidth, markdown: md, content: doc }) => {
      const { page } = await call<{ page: { id: string } }>("POST", "/pages", {
        workspaceId: spaceId,
        parentId: parentId ?? null,
        title,
        ...(icon ? { icon } : {}),
        ...(fullWidth !== undefined ? { fullWidth } : {}),
        ...(md ? { markdown: md } : doc ? { content: doc } : {}),
      });
      return json({ id: page.id, created: true });
    },
  );

  tool(
    "capture_to_inbox",
    {
      title: "Add to the inbox",
      description:
        "Drops a quick note in your inbox (a page of your personal space), to be filed later. The first line becomes its title unless one is given.",
      inputSchema: {
        text: markdown.describe("The note, in Markdown."),
        title: z.string().max(500).optional(),
        url: z.string().max(4000).optional().describe("A link the note is about."),
      },
      annotations: write,
    },
    async ({ text: note, title, url }) => {
      const { page } = await call<{ page: { id: string; title: string } }>("POST", "/inbox", { text: note, title, url });
      return json({ id: page.id, title: page.title, created: true });
    },
  );

  tool(
    "update_page",
    {
      title: "Change a page",
      description: "Changes a page's title, icon or settings: full width, font, and a database's description. Settings not given stay as they are.",
      inputSchema: {
        pageId: id("page"),
        title: z.string().max(500).optional(),
        icon: z.string().max(16).nullable().optional(),
        fullWidth: z.boolean().optional().describe("Use the whole window width instead of a centered column."),
        font: z.string().max(100).nullable().optional().describe("sans, serif, mono, or a custom font of the server; null follows the server's default."),
        description: z.string().max(2000).optional().describe("Databases only: the few lines shown under the title."),
      },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ pageId, ...changes }) => {
      const body = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
      await call("PATCH", `/pages/${encodeURIComponent(pageId)}`, body);
      return json({ ok: true });
    },
  );

  tool(
    "append_to_page",
    {
      title: "Add to a page",
      description: "Adds Markdown (or the editor's JSON) at the end of a page or database row.",
      inputSchema: { pageId: id("page"), markdown: markdown.optional(), content: content.optional() },
      annotations: write,
    },
    async ({ pageId, markdown: md, content: doc }) => {
      await call("POST", `/pages/${encodeURIComponent(pageId)}/content`, contentBody(md, doc));
      return json({ ok: true });
    },
  );

  tool(
    "find_blocks",
    {
      title: "Find blocks",
      description:
        "Finds blocks (paragraphs, headings, list items, to-dos…) by words of their text, in the pages this connection can read, to cite them with add_block_reference. " +
        "Without a query, lists the blocks of pageId. Each has its page, its text, its blockId (null when it has none yet: add_block_reference gives it one) and its path in the page.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Words of the block's text; every word must appear, the last one may be unfinished."),
        pageId: id("page").optional().describe("Without a query, the page whose blocks to list; with one, searched first."),
      },
      annotations: read,
    },
    async ({ query, pageId }) => {
      const params = new URLSearchParams({ limit: "30" });
      if (query) params.set("q", query);
      if (pageId) params.set("page", pageId);
      const { blocks } = await call<{ blocks: BlockSearchResult[] }>("GET", `/blocks/search?${params}`);
      return json(blocks);
    },
  );

  tool(
    "add_block_reference",
    {
      title: "Cite a block",
      description:
        "Adds, at the end of a page, a reference to a block found with find_blocks: it shows the block's text as it is now and leads to it, even after it moves to another page, and the block counts the citation. " +
        'To place references yourself, write them in the editor\'s JSON as {"type": "blockMention", "attrs": {"target": "<blockId>", "pageId": "<the block\'s page>"}}, or in Markdown as [↗ text](<app url>/page/<the block\'s page>#block-<blockId>).',
      inputSchema: {
        pageId: id("page").describe("The page to add the reference to."),
        blockPageId: id("page").describe("The page the block is in (pageId in find_blocks)."),
        blockId: z.string().max(100).optional().describe("The block's id, when find_blocks gave one."),
        path: z.array(z.number().int().min(0)).max(60).optional().describe("Else: its path, from find_blocks."),
        type: z.string().max(100).optional().describe("With path: its type, from find_blocks."),
        text: z.string().max(2000).optional().describe("Text before the reference, on the same line."),
      },
      annotations: write,
    },
    async ({ pageId, blockPageId, blockId, path, type, text }) => {
      let target = blockId;
      if (!target) {
        if (!path?.length || !type) throw new ApiError("Give the block's blockId, or its path and type from find_blocks.");
        target = (await call<{ blockId: string }>("POST", "/blocks/anchor", { pageId: blockPageId, path, type })).blockId;
      }
      const line = [...(text ? [{ type: "text", text: `${text.trimEnd()} ` }] : []), { type: "blockMention", attrs: { target, pageId: blockPageId } }];
      await call("POST", `/pages/${encodeURIComponent(pageId)}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: line }] } });
      return json({ ok: true, blockId: target });
    },
  );

  tool(
    "attach_file",
    {
      title: "Attach a file",
      description:
        "Uploads a file (an image, a screenshot, a PDF, a sound, a video, any document) to a page or database row and, unless show is false, adds it at the end of the page: " +
        "an image as an image, a video or a sound as a player, anything else as a file block (PDFs open in the viewer). " +
        "Returns its id, its url and the Markdown that shows it (![name](url) for an image, [name](url) otherwise), to place it elsewhere with the writing tools. " +
        "The server's upload size limit applies.",
      inputSchema: {
        pageId: id("page"),
        filename: z.string().min(1).max(255).describe('The file\'s name, with its extension ("screenshot.png").'),
        content: z.string().min(1).describe("The file's bytes in base64, or a data: URL (data:image/png;base64,…)."),
        mimeType: z
          .string()
          .max(255)
          .regex(/^[\w.+-]+\/[\w.+-]+$/)
          .optional()
          .describe("Its type (image/png, application/pdf…); by default, the data: URL's, or guessed from the name."),
        show: z.boolean().optional().describe("Add a block showing the file at the end of the page (default true); false only uploads it."),
      },
      annotations: write,
    },
    async ({ pageId, filename, content: base64, mimeType, show }) => {
      const pid = encodeURIComponent(pageId);
      const decoded = decodeFileContent(base64);
      if (!decoded) throw new ApiError("content must be the file's bytes in base64, or a data: URL (data:image/png;base64,…).");
      if (show !== false) {
        // Refused before the upload, so that no file is left behind that nothing shows.
        const { page } = await call<{ page: { kind: string; title: string; locked?: boolean } }>("GET", `/pages/${pid}`);
        if (page.kind === "database") throw new ApiError(`"${page.title}" is a database: attach the file to one of its rows, or to a page.`);
        if (page.locked) throw new ApiError(`"${page.title}" is locked: unlock it first, or attach the file with show false.`);
      }
      const { attachment } = await call.upload<{ attachment: { id: string; filename: string; mimeType: string; size: number; url: string } }>(
        `/pages/${pid}/attachments`,
        { filename, mimeType: attachedMimeType(mimeType, decoded.mimeType, filename), data: decoded.data },
      );
      if (show !== false) {
        const block = fileBlock({ url: attachment.url, name: attachment.filename, size: attachment.size, mimeType: attachment.mimeType });
        try {
          await call("POST", `/pages/${pid}/content`, { content: { type: "doc", content: [block] } });
        } catch (err) {
          // The page can't show it after all: no file left behind that nothing shows.
          await call("DELETE", `/attachments/${encodeURIComponent(attachment.id)}`).catch(() => undefined);
          throw err;
        }
      }
      return json({ ...attachment, markdown: fileMarkdown(attachment), shown: show !== false });
    },
  );

  tool(
    "replace_page_content",
    {
      title: "Rewrite a page",
      description:
        "Replaces all of a page's content with this Markdown (or the editor's JSON). The previous content stays in the page's history. Read the page first.",
      inputSchema: { pageId: id("page"), markdown: markdown.optional(), content: content.optional() },
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    async ({ pageId, markdown: md, content: doc }) => {
      await call("PUT", `/pages/${encodeURIComponent(pageId)}/content`, contentBody(md, doc));
      return json({ ok: true });
    },
  );

  tool(
    "restore_page_version",
    {
      title: "Put back a version",
      description:
        "Puts an earlier version of a page or database row back (see list_page_history): its content and its title. " +
        "The current content is saved in the history first, so this can be undone the same way.",
      inputSchema: { pageId: id("page"), versionId: z.string().min(1).describe("The version's id, from list_page_history.") },
      annotations: { ...write, destructiveHint: true },
    },
    async ({ pageId, versionId }) => {
      await call("POST", `/pages/${encodeURIComponent(pageId)}/history/${encodeURIComponent(versionId)}/restore`);
      return json({ ok: true });
    },
  );

  tool(
    "move_page",
    {
      title: "Move a page",
      description: "Moves a page under another page of the same space, or to its root.",
      inputSchema: { pageId: id("page"), parentId: z.string().nullable().describe("The new parent's id, or null for the root.") },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ pageId, parentId }) => {
      await call("POST", `/pages/${encodeURIComponent(pageId)}/move`, { parentId });
      return json({ ok: true });
    },
  );

  tool(
    "trash_page",
    {
      title: "Move to the trash",
      description: "Moves a page, a database or a database row to the trash, with its subpages. It can be brought back with restore_page.",
      inputSchema: { pageId: id("page") },
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    async ({ pageId }) => {
      await call("DELETE", `/pages/${encodeURIComponent(pageId)}`);
      return json({ ok: true });
    },
  );

  tool(
    "list_trash",
    {
      title: "List the trash",
      description:
        "The pages, databases and database rows of a space that are in the trash and that you may restore, latest first, with when they were trashed. " +
        "A page's subpages went with it and are not listed: restoring it brings them back.",
      inputSchema: { spaceId: id("space") },
      annotations: read,
    },
    async ({ spaceId }) => {
      const { pages } = await call<{ pages: TrashedPage[] }>("GET", `/workspaces/${encodeURIComponent(spaceId)}/trash`);
      return json(pages.map((p) => ({ id: p.id, title: p.title, ...(p.icon ? { icon: p.icon } : {}), trashedAt: p.deletedAt })));
    },
  );

  tool(
    "restore_page",
    {
      title: "Restore from the trash",
      description:
        "Takes a page, a database or a database row out of the trash (see list_trash), with its subpages, back where it was; " +
        "at the root of its space if the page it was in is still in the trash.",
      inputSchema: { pageId: id("page") },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ pageId }) => {
      await call("POST", `/pages/${encodeURIComponent(pageId)}/restore`);
      return json({ ok: true, restored: true });
    },
  );

  tool(
    "add_comment",
    {
      title: "Comment or reply",
      description:
        "Comments on a page or database row (pageId: a new thread about the whole page), or replies in a thread (threadId, from list_comments; " +
        "a reply to a resolved thread opens it again). Plain text; <@userId> mentions someone, who is told. People see that you wrote it, not your user. " +
        "To answer a review, reply in its thread with what you changed; don't resolve it unless asked.",
      inputSchema: {
        pageId: z.string().min(1).optional().describe("The page to comment on, for a new thread."),
        threadId: z.string().min(1).optional().describe("The thread to reply in, instead."),
        text: z.string().trim().min(1).max(10_000).describe("The comment."),
      },
      annotations: write,
    },
    async ({ pageId, threadId, text: body }) => {
      if (!pageId === !threadId) throw new ApiError("Give pageId to start a thread, or threadId to reply in one (not both).");
      const { thread } = threadId
        ? await call<{ thread: CommentThread }>("POST", `/comments/threads/${encodeURIComponent(threadId)}/replies`, { body })
        : await call<{ thread: CommentThread }>("POST", `/pages/${encodeURIComponent(pageId!)}/comments`, { body });
      return json({ ok: true, threadId: thread.id, commentId: thread.comments.at(-1)?.id });
    },
  );

  tool(
    "resolve_comment",
    {
      title: "Resolve a comment",
      description:
        "Marks a comment thread as resolved (resolved: false opens it again). Only when your user asks you to: a resolved thread is hidden from the page, " +
        "and they may want to check your change first. People see that you resolved it.",
      inputSchema: {
        threadId: z.string().min(1).describe("The thread's id, from list_comments."),
        resolved: z.boolean().optional().describe("false to open it again (default true)."),
      },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ threadId, resolved }) => {
      const { thread } = await call<{ thread: CommentThread }>("POST", `/comments/threads/${encodeURIComponent(threadId)}/resolve`, {
        resolved: resolved ?? true,
      });
      return json({ ok: true, threadId: thread.id, resolved: !!thread.resolvedAt });
    },
  );

  tool(
    "create_database",
    {
      title: "Create a database",
      description: "Creates a database (a table): a title column, then the columns given.",
      inputSchema: {
        spaceId: id("space"),
        parentId: z.string().nullable().optional().describe("The parent page's id; none for the root of the space."),
        title: z.string().max(500),
        columns: z
          .array(
            z.object({
              name: z.string().min(1).max(100),
              type: z.enum(["text", "number", "currency", "percent", "checkbox", "date", "select", "multi_select", "status", "person", "url", "email", "phone", "file"]),
              options: z
                .array(z.string().min(1).max(100))
                .max(100)
                .optional()
                .describe("For select and multi_select: the option names. A status column starts with Not started, In progress and Done."),
            }),
          )
          .max(50)
          .optional(),
      },
      annotations: write,
    },
    async ({ spaceId, parentId, title, columns: cols }) => {
      const { database } = await call<DatabaseAnswer>("POST", "/databases", { workspaceId: spaceId, parentId: parentId ?? null, title });
      // The columns a new database starts with, besides its title, give way to the ones asked for.
      if (cols?.length) for (const p of database.properties) if (p.type !== "title") await call("DELETE", `/databases/${database.id}/properties/${p.id}`);
      for (const c of cols ?? []) {
        const options = c.type === "status" ? undefined : c.options?.map((name, i) => ({ id: randomUUID().slice(0, 8), name, color: OPTION_COLORS[(i + 1) % OPTION_COLORS.length] }));
        await call("POST", `/databases/${database.id}/properties`, { name: c.name, type: c.type, config: options ? { options } : {} });
      }
      const { database: done } = await call<DatabaseAnswer>("GET", `/databases/${database.id}`);
      return json({ id: done.id, columns: columns(done.properties) });
    },
  );

  tool(
    "add_database_row",
    {
      title: "Add a row",
      description:
        "Adds a row to a database, with its cell values by column name and, optionally, page content in Markdown (or the editor's JSON). " +
        "It goes last, or right after the row given as after (views without a sort show the rows in that order).",
      inputSchema: {
        databaseId: id("database"),
        values: cellValues,
        markdown: markdown.optional(),
        content: content.optional(),
        after: z.string().min(1).nullable().optional().describe("The id of the row to put it right after; null puts it first. By default, last."),
      },
      annotations: write,
    },
    async ({ databaseId, values, markdown: md, content: doc, after }) => {
      const { row } = await call<{ row: { id: string } }>("POST", `/databases/${encodeURIComponent(databaseId)}/rows`, {
        values,
        ...(md ? { markdown: md } : doc ? { content: doc } : {}),
        ...(after !== undefined ? { after } : {}),
      });
      return json({ id: row.id, created: true });
    },
  );

  tool(
    "update_database_row",
    {
      title: "Change a row",
      description: "Changes cells of a database row; cells not named stay as they are.",
      inputSchema: { databaseId: id("database"), rowId: id("row"), values: cellValues },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ databaseId, rowId, values }) => {
      await call("PATCH", `/databases/${encodeURIComponent(databaseId)}/rows/${encodeURIComponent(rowId)}`, { values });
      return json({ ok: true });
    },
  );

  tool(
    "duplicate_row",
    {
      title: "Duplicate a row",
      description: "Copies a database row (its cells, page content, subpages and files) right after it. The copy gets a number of its own and no sub-items.",
      inputSchema: { databaseId: id("database"), rowId: id("row") },
      annotations: write,
    },
    async ({ databaseId, rowId }) => {
      const { row } = await call<{ row: { id: string; title: string } }>(
        "POST",
        `/databases/${encodeURIComponent(databaseId)}/rows/${encodeURIComponent(rowId)}/duplicate`,
      );
      return json({ id: row.id, title: row.title, created: true });
    },
  );

  tool(
    "move_database_row",
    {
      title: "Move a row",
      description: "Puts a row right after another one, or first, in the database's own order: the one views without a sort show.",
      inputSchema: {
        databaseId: id("database"),
        rowId: id("row"),
        after: z.string().min(1).nullable().describe("The id of the row to put it right after; null puts it first."),
      },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ databaseId, rowId, after }) => {
      await call("POST", `/databases/${encodeURIComponent(databaseId)}/rows/${encodeURIComponent(rowId)}/move`, { after });
      return json({ ok: true });
    },
  );

  const getDatabase = async (databaseId: string) => (await call<DatabaseAnswer>("GET", `/databases/${encodeURIComponent(databaseId)}`)).database;
  const columnAnswer = async (databaseId: string, columnId: string) => {
    const database = await getDatabase(databaseId);
    return columns(database.properties).find((c) => c.id === columnId);
  };

  tool(
    "add_column",
    {
      title: "Add a column",
      description:
        "Adds a column at the end of a database. select and multi_select take their options; a status column starts with Not started, In progress and Done unless options are given. " +
        "formula takes its expression; unique_id numbers the rows, after an optional prefix.",
      inputSchema: {
        databaseId: id("database"),
        name: z.string().trim().min(1).max(100),
        type: z.enum(COLUMN_TYPES),
        options: z.array(optionInput).max(100).optional().describe("select, multi_select, status: the options, as names or {name, color, group}."),
        description: z.string().max(1000).optional().describe("A short note on what the column is for, shown when its header is hovered."),
        expression: z.string().max(5000).optional().describe('formula: the expression, e.g. prop("Price") * 1.2.'),
        prefix: z.string().max(20).optional().describe("unique_id: written before the number (TASK for TASK-12)."),
      },
      annotations: write,
    },
    async ({ databaseId, name, type, options, description, expression, prefix }) => {
      const database = await getDatabase(databaseId);
      assertFreeName(database.properties, name);
      if (options?.length && !hasOptions(type)) throw new ApiError(`A ${type} column has no options.`);
      const config: Record<string, unknown> = {
        ...(options?.length ? { options: newOptions(options, []) } : {}),
        ...(description ? { description } : {}),
        ...(type === "formula" && expression ? { expression } : {}),
        ...(type === "unique_id" && prefix ? { prefix } : {}),
      };
      const { property } = await call<{ property: DatabaseProperty }>("POST", `/databases/${encodeURIComponent(databaseId)}/properties`, { name, type, config });
      return json({ created: true, column: await columnAnswer(databaseId, property.id) });
    },
  );

  tool(
    "update_column",
    {
      title: "Change a column",
      description:
        "Renames a column, changes its description or formula, and adds, renames or recolours options of a select, multi-select or status column: " +
        "the other options, and the cells that use them, stay as they are. " +
        "Changing its type converts every value, and removing options empties the cells that use them: values can be lost for good, so the tool refuses " +
        "and says how many cells would be cleared or converted; ask your user, and only then call again with confirm: true.",
      inputSchema: {
        databaseId: id("database"),
        column: z.string().min(1).describe("The column's name (or id)."),
        name: z.string().trim().min(1).max(100).optional().describe("Its new name."),
        description: z.string().max(1000).optional().describe('A short note on what it is for; "" removes it.'),
        expression: z.string().max(5000).optional().describe("formula: the new expression."),
        addOptions: z.array(optionInput).max(100).optional().describe("Options to add, after the others: names, or {name, color, group}."),
        renameOptions: z.record(z.string(), z.string().trim().min(1).max(100)).optional().describe('New names of options, by their current name: {"Todo": "To do"}.'),
        optionColors: z.record(z.string(), z.enum(OPTION_COLORS)).optional().describe('New colours of options, by name: {"Urgent": "red"}.'),
        removeOptions: z.array(z.string()).max(500).optional().describe("Options to remove, by name: the cells that use them are emptied."),
        type: z.enum(COLUMN_TYPES).optional().describe("A new type: every value is converted, and those that don't fit are emptied. Not with option changes."),
        confirm: z.boolean().optional().describe("true once your user has agreed to lose the values the tool said would be cleared or converted."),
      },
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    async ({ databaseId, column, name, description, expression, addOptions, renameOptions, optionColors, removeOptions, type, confirm }) => {
      const database = await getDatabase(databaseId);
      const prop = findColumn(database.properties, column);
      const retype = type !== undefined && type !== prop.type;
      if (retype && (addOptions?.length || renameOptions || optionColors || removeOptions?.length || expression !== undefined)) {
        throw new ApiError("Change the type on its own, then the options or the formula.");
      }
      const body: { name?: string; config?: Record<string, unknown> } = {};
      if (name !== undefined && name !== prop.name) {
        assertFreeName(database.properties, name, prop.id);
        body.name = name;
      }
      const config: Record<string, unknown> = structuredClone(prop.config);
      let configChanged = false;
      if (description !== undefined) {
        if (description.trim()) config.description = description;
        else delete config.description;
        configChanged = true;
      }
      if (expression !== undefined) {
        if (prop.type !== "formula") throw new ApiError(`"${prop.name}" is not a formula column.`);
        config.expression = expression;
        configChanged = true;
      }
      if (addOptions?.length || renameOptions || optionColors || removeOptions?.length) {
        if (!hasOptions(prop.type)) throw new ApiError(`"${prop.name}" (${prop.type}) has no options.`);
        const removed = new Set((removeOptions ?? []).map((key) => findOption(prop, key).id));
        const options = (prop.config.options ?? []).filter((o) => !removed.has(o.id)).map((o) => ({ ...o }));
        for (const [from, to] of Object.entries(renameOptions ?? {})) {
          const option = options.find((o) => o.id === findOption(prop, from).id)!;
          if (options.some((o) => o !== option && o.name.toLowerCase() === to.toLowerCase())) throw new ApiError(`There is already an option "${to}".`);
          option.name = to;
        }
        for (const [key, color] of Object.entries(optionColors ?? {})) options.find((o) => o.id === findOption(prop, key).id)!.color = color;
        config.options = [...options, ...newOptions(addOptions ?? [], options)];
        configChanged = true;
      }
      if (configChanged) body.config = config;
      const changes: { name?: string; type?: string; config?: Record<string, unknown> } = { ...body };
      if (retype) {
        // The note on the column and where it shows stay; the rest of its settings are the new type's.
        changes.type = type;
        changes.config = Object.fromEntries(Object.entries(config).filter(([k]) => k === "description" || k === "pageVisibility"));
      }
      if (!Object.keys(changes).length) throw new ApiError("Nothing to change: give a new name, a description, an expression, option changes or a type.");
      const url = `/databases/${encodeURIComponent(databaseId)}/properties/${encodeURIComponent(prop.id)}`;
      let impact: { rows: number; cleared: number; converted: number } | undefined;
      if (retype || removeOptions?.length) {
        impact = await call<{ rows: number; cleared: number; converted: number }>("PATCH", url, { ...changes, dryRun: true });
        if ((impact.cleared || impact.converted) && !confirm) {
          const what = retype ? `Changing "${prop.name}" from ${prop.type} to ${type}` : `Removing ${removeOptions!.length === 1 ? "this option" : "these options"} from "${prop.name}"`;
          const lost = [impact.cleared ? `empty ${impact.cleared} cell${impact.cleared > 1 ? "s" : ""}` : "", impact.converted ? `change ${impact.converted}` : ""]
            .filter(Boolean)
            .join(" and ");
          throw new ApiError(
            `${what} would ${lost} of its ${impact.rows} rows. Nothing was changed. The values lost can't be brought back: neither the trash nor the page history keeps them. ` +
              "Tell your user what would be lost and ask them; only if they agree, call again with confirm: true.",
          );
        }
      }
      await call("PATCH", url, changes);
      return json({ ok: true, column: await columnAnswer(databaseId, prop.id), ...(impact ? { cleared: impact.cleared, converted: impact.converted } : {}) });
    },
  );

  tool(
    "delete_column",
    {
      title: "Delete a column",
      description:
        "Deletes a column of a database, and its values in every row, for good: no trash or history keeps them. " +
        "Deleting a sub-items or dependencies column also deletes the column paired with it. While the column holds values, the tool refuses and says how many rows would lose one; " +
        "ask your user, and only then call again with confirm: true.",
      inputSchema: {
        databaseId: id("database"),
        column: z.string().min(1).describe("The column's name (or id)."),
        confirm: z.boolean().optional().describe("true once your user has agreed to lose the values the tool said would be erased."),
      },
      annotations: { ...write, destructiveHint: true },
    },
    async ({ databaseId, column, confirm }) => {
      const database = await getDatabase(databaseId);
      const prop = findColumn(database.properties, column);
      const url = `/databases/${encodeURIComponent(databaseId)}/properties/${encodeURIComponent(prop.id)}`;
      const impact = await call<{ rows: number; cleared: number; alsoDeletes?: { name: string } }>("DELETE", `${url}?dryRun=true`);
      const pair = impact.alsoDeletes ? `, and the column "${impact.alsoDeletes.name}" paired with it` : "";
      if (impact.cleared && !confirm) {
        throw new ApiError(
          `Deleting "${prop.name}" would erase its values in ${impact.cleared} of the ${impact.rows} rows${pair}. Nothing was deleted. ` +
            "The values can't be brought back: neither the trash nor the page history keeps them. Tell your user what would be lost and ask them; only if they agree, call again with confirm: true.",
        );
      }
      await call("DELETE", url);
      return json({ ok: true, deleted: prop.name, ...(impact.alsoDeletes ? { alsoDeleted: impact.alsoDeletes.name } : {}), cleared: impact.cleared });
    },
  );

  tool(
    "create_view",
    {
      title: "Create a view",
      description:
        "Adds a view to a database (a table, board, list, gallery, calendar or timeline), with its filters, sorts, grouping and hidden columns given by column and option names. " +
        "copyOf starts from another view's settings. dataSource adds a tab showing the rows of another database (its settings then name that database's columns). " +
        "Views only change how rows are shown: no row is changed.",
      inputSchema: {
        databaseId: id("database"),
        name: z.string().trim().min(1).max(100),
        type: z.enum(["table", "board", "list", "gallery", "calendar", "timeline"]).optional().describe("table by default."),
        copyOf: z.string().min(1).optional().describe("The id of a view whose settings to start from."),
        dataSource: z.string().min(1).optional().describe("The id of another database, in the same space, whose rows this tab shows."),
        ...viewSettings,
      },
      annotations: write,
    },
    async ({ databaseId, name, type, copyOf, dataSource, ...settings }) => {
      const database = await getDatabase(databaseId);
      const source = copyOf ? database.views.find((v) => v.id === copyOf) : undefined;
      if (copyOf && !source) throw new ApiError(`No view ${copyOf} in this database: see get_database.`);
      const shown = dataSource && dataSource !== databaseId ? dataSource : (source?.source?.id ?? null);
      // Names are checked before the view is made, so that a mistake leaves nothing behind.
      const base = source && (source.source?.id ?? null) === shown ? source.config : {};
      const config = viewConfig(shown ? (await getDatabase(shown)).properties : database.properties, base ?? {}, settings);
      const dbId = encodeURIComponent(databaseId);
      const { view } = await call<{ view: DatabaseViewInfo }>("POST", `/databases/${dbId}/views`, {
        name,
        type: type ?? source?.type ?? "table",
        ...(copyOf ? { duplicateOf: copyOf } : {}),
        ...(dataSource ? { sourceId: dataSource } : {}),
      });
      if (Object.values(settings).some((v) => v !== undefined)) {
        try {
          await call("PATCH", `/databases/${dbId}/views/${encodeURIComponent(view.id)}`, { config });
        } catch (err) {
          await call("DELETE", `/databases/${dbId}/views/${encodeURIComponent(view.id)}`).catch(() => undefined);
          throw err;
        }
      }
      const done = await getDatabase(databaseId);
      const made = done.views.find((v) => v.id === view.id) ?? view;
      return json({ created: true, view: viewForAgent(await viewProperties(getDatabase, done.properties, made), made) });
    },
  );

  tool(
    "update_view",
    {
      title: "Change a view",
      description:
        "Renames a view, changes its type, or its filters, sorts, grouping and hidden columns (by column and option names). Settings not given stay as they are. No row is changed.",
      inputSchema: {
        databaseId: id("database"),
        viewId: id("view"),
        name: z.string().trim().min(1).max(100).optional(),
        type: z.enum(["table", "board", "list", "gallery", "calendar", "timeline"]).optional(),
        ...viewSettings,
      },
      annotations: { ...write, idempotentHint: true },
    },
    async ({ databaseId, viewId, name, type, ...settings }) => {
      const database = await getDatabase(databaseId);
      const view = database.views.find((v) => v.id === viewId);
      if (!view) throw new ApiError(`No view ${viewId} in this database: see get_database.`);
      const changed = Object.values(settings).some((v) => v !== undefined);
      if (!name && !type && !changed) throw new ApiError("Nothing to change: give a name, a type or settings.");
      const properties = await viewProperties(getDatabase, database.properties, view);
      await call("PATCH", `/databases/${encodeURIComponent(databaseId)}/views/${encodeURIComponent(viewId)}`, {
        ...(name ? { name } : {}),
        ...(type ? { type } : {}),
        ...(changed ? { config: viewConfig(properties, view.config ?? {}, settings) } : {}),
      });
      const done = await getDatabase(databaseId);
      return json({ ok: true, view: viewForAgent(properties, done.views.find((v) => v.id === viewId)!) });
    },
  );

  tool(
    "delete_view",
    {
      title: "Delete a view",
      description: "Deletes a view of a database: its settings go, its rows stay. A database keeps at least one view.",
      inputSchema: { databaseId: id("database"), viewId: id("view") },
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    async ({ databaseId, viewId }) => {
      await call("DELETE", `/databases/${encodeURIComponent(databaseId)}/views/${encodeURIComponent(viewId)}`);
      return json({ ok: true });
    },
  );

  return server;
}

/**
 * The MCP server (Streamable HTTP, without sessions), for AI agents such as Claude: each request is answered on its
 * own, with the tools of the token it carries. Tokens are personal API tokens, or tokens given to an app with OAuth.
 */
export const mcpRoutes: FastifyPluginAsync = async (app) => {
  const metadata = `${app.config.appUrl}/.well-known/oauth-protected-resource/mcp`;
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id",
    "access-control-expose-headers": "www-authenticate, mcp-session-id",
  };
  const rpcError = (code: number, message: string) => ({ jsonrpc: "2.0", error: { code, message }, id: null });

  app.options("/mcp", async (_req, reply) =>
    reply
      .headers({ ...cors, "access-control-allow-methods": "GET, POST, DELETE, OPTIONS" })
      .status(204)
      .send(),
  );

  // Files sent to attach_file come in base64 (a third larger than the file), within the upload size limit.
  const bodyLimit = Math.max(5 * 1024 * 1024, Math.ceil((app.config.maxUploadMb * 1024 * 1024 * 4) / 3) + 1024 * 1024);

  app.post("/mcp", { bodyLimit }, async (req, reply) => {
    reply.headers(cors);
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
    const found = bearer ? findTokenUser(app.db, bearer) : null;
    if (!found) {
      // Tells the app where to sign in (OAuth discovery).
      return reply
        .status(401)
        .header("www-authenticate", `Bearer resource_metadata="${metadata}"${bearer ? ', error="invalid_token"' : ""}`)
        .send(rpcError(-32001, "Unauthorized"));
    }
    const server = buildServer(apiCaller(app, req), found.scope);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.raw.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    reply.hijack();
    for (const [k, v] of Object.entries(cors)) reply.raw.setHeader(k, v);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });

  // Without sessions, there is no stream to open or session to end.
  for (const method of ["GET", "DELETE"] as const) {
    app.route({
      method,
      url: "/mcp",
      handler: async (_req, reply) =>
        reply
          .headers({ ...cors, allow: "POST" })
          .status(405)
          .send(rpcError(-32000, "Method not allowed.")),
    });
  }
};
