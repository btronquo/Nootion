# Connecting AI agents (MCP)

Nootion has a built-in [MCP](https://modelcontextprotocol.io) server, so that Claude or another AI assistant can
search, read and write your pages and databases, as you, within the spaces you choose.

- [Connecting Claude (claude.ai, desktop and mobile apps)](#connecting-claude)
- [Connecting Claude Code or another agent](#connecting-claude-code-or-another-agent)
- [What an agent can do](#what-an-agent-can-do)
- [Keeping an eye on agents](#keeping-an-eye-on-agents)
- [For developers](#for-developers)

The server's address is `APP_URL` followed by `/mcp`, e.g. `https://mynootion.example.com/mcp`. It is shown in
**My account › AI agents (MCP)**.

## Connecting Claude

Claude's custom connectors work on claude.ai and in the desktop and mobile apps.

1. Nootion must be **reachable from the internet over HTTPS**: Claude connects from Anthropic's servers, not from your
   computer. Put Nootion behind an HTTPS reverse proxy or a tunnel (Cloudflare Tunnel, Tailscale Funnel…) and set
   `APP_URL` to that public `https://…` address (see [DEPLOYMENT.md](DEPLOYMENT.md)). The proxy must pass on `/mcp`,
   `/oauth/…`, `/api/…` and `/.well-known/…`, which it does when it forwards everything to Nootion.
2. In Claude, open **Settings › Connectors**, choose **Add custom connector**, give it a name and paste the server's
   address. No client id or secret is needed.
3. Claude opens a Nootion page (sign in if asked). Choose the spaces Claude may reach and whether it may only read or
   also write, then **Allow**.

The connection then shows in **My account › API tokens** as a *connected app*. Revoke it there to disconnect Claude at
once. Signing in again from Claude asks you again.

Behind the scenes this is OAuth 2.1 with PKCE and dynamic client registration: Claude registers itself, gets a code
once you allow it, and exchanges it for an access token that lasts an hour and that it renews by itself. A connected
app that makes no request for 90 days is disconnected: it has to be allowed again.

## Connecting Claude Code or another agent

Agents that let you set a header (Claude Code, scripts, most MCP clients) can use a **personal token** instead, and
work on your local network too, without HTTPS:

1. In **My account › API tokens**, create a token for the spaces the agent should reach, read only or read and
   write.
2. Add the server with the token. For Claude Code:

   ```sh
   claude mcp add --transport http nootion https://mynootion.example.com/mcp --header "Authorization: Bearer nt_…"
   ```

Agents that only know OAuth connect as Claude does above.

## What an agent can do

| Tool | What it does |
| --- | --- |
| `whoami` | The user it acts as (id, name, role) and what the connection may reach: its user id fills a person column or the author filter of `search`. |
| `search` | Searches titles, content, values of database rows and attached files (PDFs, scans); filters: space, kind, database, author, edited since. |
| `list_spaces`, `list_pages` | The spaces it can reach, and the tree of pages and databases of one. |
| `read_page` | A page as Markdown (or the editor's JSON, with `format: "json"`), with its place in the tree; for a database row, its cell values too. With a `versionId`, an earlier version of it. |
| `list_page_history` | The saved versions of a page or row, latest first: when, its title then, who changed it, the agent that wrote it (`agent`), and for a restored version when the one it puts back was made (`restoredFrom`). |
| `list_databases`, `get_database` | Databases, and a database's columns, select options and views, with each view's filters, sorts, grouping and hidden columns by column and option names. |
| `query_database` | Rows filtered and sorted, with their values by column name. |
| `create_page` | A new page, with its content in Markdown (callouts, toggles and highlights included) or as the editor's JSON (`content`), as `append_to_page`, `replace_page_content` and `add_database_row` also take it. |
| `capture_to_inbox` | Drops a quick note in your inbox, to file later. |
| `append_to_page`, `replace_page_content` | Adds to a page, or rewrites it (the previous content stays in its history). |
| `find_blocks`, `add_block_reference` | Finds blocks by words of their text, then adds at the end of a page a reference to one: it shows the block's text as it is now and follows it when it moves. References can also be written in the editor's JSON (`blockMention`) or in Markdown (`[↗ text](…/page/<page>#block-<block>)`). |
| `attach_file` | Adds a file to a page or database row (an image, a screenshot, a PDF, a sound, any document), sent in base64 or as a `data:` URL, and shows it at the end of the page; or only uploads it (`show: false`) and returns its `url` and the Markdown (`![name](url)` or `[name](url)`) to place it with the writing tools. The server's upload size limit applies (`MAX_UPLOAD_MB`). |
| `update_page`, `move_page`, `trash_page` | Renames or changes its settings (full width, font, a database's description), moves, or moves to the trash (from which you can restore it). |
| `list_trash`, `restore_page` | What is in a space's trash, and takes a page, database or row out of it with its subpages, so that an agent can undo a `trash_page`. |
| `restore_page_version` | Puts an earlier version of a page back (content and title), to undo a rewrite. The current content is saved in the history first, so a restore can be undone too. |
| `list_comments` | The comment threads of a page or row, the open ones first (`includeResolved` for the others too): the passage each is about, and its comments with their author and the agent that wrote one (`agent`). |
| `add_comment` | Comments on a page (`pageId`, a new thread about the whole page) or replies in a thread (`threadId`). Plain text; `<@userId>` mentions someone. |
| `resolve_comment` | Resolves a thread, or opens it again (`resolved: false`). Agents are told to do it only when you ask: otherwise they reply with what they changed and leave the thread for you to check. |
| `create_database` | A new database with the columns asked for. |
| `add_database_row`, `update_database_row` | Adds a row (with its page content), last or right after another one (`after`), or changes cells. |
| `duplicate_row`, `move_database_row` | Copies a row (cells, content, subpages, files) right after it, or puts a row right after another one, or first, in the order views without a sort show. |
| `add_column`, `update_column` | Adds a column (with its options, description, formula or prefix), or renames a column, changes its description or formula, and adds, renames or recolours options. The other options, and the cells that use them, stay as they are. |
| `delete_column`, and `update_column` with `type` or `removeOptions` | Deletes a column, changes its type or removes options. These can erase cell values for good, so the tool first refuses and says how many cells would be emptied or converted; agents are told to ask you before calling again with `confirm: true`. A column without values goes at once. |
| `create_view`, `update_view`, `delete_view` | Adds a view (table, board, list, gallery, calendar, timeline), possibly starting from another one's settings, changes one, or deletes one, with filters, sorts, grouping, date column and hidden columns given by column and option names. `dataSource` adds a tab showing another database of the same space (its settings then name that database's columns; `get_database` shows such views with `dataSource`). Views only change how rows are shown; a database keeps at least one. |

With read-only access, an agent only gets the reading tools. It acts as you: it can't reach what you can't, and its
changes show at once to people who have the page open. It can't delete anything for good, change sharing, public
links, your account or the administration, and the values that deleting a column, changing its type or removing
options would erase are first counted for you to agree to. A locked database keeps its columns and views (its rows can still be
filled in).

## Keeping an eye on agents

- Every version of a page written by an agent is kept in the page's **history**, marked *via Claude* (the token's
  name), and so is a version an agent puts back.
- A **comment** written by an agent shows *via Claude* next to your name, even though it uses your access, and so does
  a thread it resolved: you tell its answers from your own remarks.
- **My account › API tokens** lists what apps and agents changed, latest first (the last 1000 changes): which page
  they created, completed, rewrote, which rows they added or changed.

## For developers

The server speaks MCP's Streamable HTTP transport, without sessions: `POST /mcp` with a JSON-RPC message and an
`Authorization: Bearer` header. Without a valid token it answers `401` with a `WWW-Authenticate` header pointing to
`/.well-known/oauth-protected-resource/mcp`, from which clients discover the OAuth server
(`/.well-known/oauth-authorization-server`): registration at `/api/oauth/register`, consent page at
`/oauth/authorize`, tokens at `/api/oauth/token` (`authorization_code` with S256 PKCE, `refresh_token`), revocation at
`/api/oauth/revoke`. Redirect addresses must be `https://…` or on `localhost`.

The tools call the [REST API](API.md) as the token's user, so they follow the same permissions and the same rate
limit (300 requests a minute, `API_RATE_LIMIT`).
