# Features

Everything Nootion does today, by theme. Each guide of the documentation goes into the details.

## New in 5.0

![A PDF open on the whole screen, with highlights and the list of them beside it](../../docs/screenshots/pdf-viewer.png)

- **PDFs in pages**: read them where they are or full screen, highlight passages, comment on them and quote them in
  another page. See [Reading and annotating PDFs](../../docs/EDITOR.md#reading-and-annotating-pdfs).
- **Public forms on databases**: anyone with the link answers, and each answer becomes a row. See
  [Public forms](../../docs/DATABASES.md#public-forms).
- **Template gallery**: ready-made templates in your language, templates shared with the whole server, and template
  files to carry them from one server to another. See [Template gallery](../../docs/EDITOR.md#template-gallery).
- **Filterable graph**: by space, by database tag, or the local graph around one page. See
  [Page graph](../../docs/EDITOR.md#page-graph).
- **Mini-sites**: a public page and its subpages published as a small website, with a search and a domain of its
  own. See [Mini-sites](../../docs/EDITOR.md#mini-sites).
- **Ask the AI about everything you can read**, with the pages cited. See
  [AI assistant](../../docs/AI_ASSISTANT.md#questions-on-everything-you-can-read).
- **Restore one block** from a page's history. See
  [Restoring one block](../../docs/EDITOR.md#restoring-one-block-from-the-history).
- **Daily notes**, **colour themes** of your own, **fonts of pages**, **rows in a side panel**, animated boards, and a
  **CalDAV calendar** plugin.

## Pages and editor

![A callout and a list shown in two pages at once, with the synced block menu](../../docs/screenshots/synced-blocks.png)

- **Block editor** with "/" commands: to-do lists, tables, callouts, toggles, columns, images and files, videos,
  links between pages with "@", people mentions and a table of contents.
- **Real-time collaboration**: several people edit the same page at once; comments on a passage or on the whole page,
  with replies, and @mentions that notify.
- **Synced blocks**: the same content in several pages, edited from any of them.
- **Block references**: cite a block of another page (type `((` and its words), kept up to date and followed when it
  moves; each cited block counts its citations and leads to them. **Move blocks** to another page, links and comments
  included, and undo it. See [References to blocks](../../docs/EDITOR.md#references-to-blocks).
- **Four levels of headings**, and **several blocks changed at once**: select them, then turn them all into headings,
  a list, quotes or code from the menu of their handle. See [Selecting several blocks](../../docs/EDITOR.md#selecting-several-blocks).
- **Equations** in LaTeX, in a line or as a block, and **Mermaid diagrams** drawn as you type.
- **Code blocks** coloured for about 35 languages, a **drawing block** with a full-screen whiteboard.
- **Page history** with authors and highlighted changes, any version or a single block restored, backlinks, a graph
  of the links between pages (and, if you wish, between database rows), filtered by space or tag, or around one page.
- **PDFs** shown in the page, with highlights, comments and quotes.
- **Daily notes**, a **template gallery** with ready-made templates, and **fonts** chosen for each page.
- **Tabs** to keep several pages open, **quick capture** (Ctrl+Alt+N) to drop a note in your inbox.
- **Lock** a page against accidental edits, **print** or save it as PDF.

See [Writing and finding](../../docs/EDITOR.md).

## Databases

![A database shown as a board grouped by status](../../docs/screenshots/database-board.png)

- **Typed columns**: text, number, currency, percent and progress bars, dates, select, status, checkbox, link, e-mail,
  phone, person, files, numbered IDs, created and edited times and authors.
- **Six views**, each with its own filters, sorts and groups: table, board, list, gallery, calendar and timeline. Their
  tabs take an icon each and move by dragging; the bar of filters and sorts hides with a click.
- **Another database in a tab**: a view tab can show another database of the space, with its own layout, filters and
  sorts, and the rights each person has there.
- **Currencies** with their own sign, and a default currency for each account.
- **Covers as data**: a file column can give every row its cover, on its page, its gallery card and public pages.
- **Relations** both ways, **rollups** and **formulas**, with an editor that checks them as you type.
- **Sub-items and dependencies**, drawn as arrows on the timeline.
- Rows open in a **side panel** beside the page; board cards glide into place as you drag them.
- **Public forms**: each answer becomes a row, with questions that depend on earlier answers.
- **Linked views** of a database in any page, **calculations** under columns, **templates** that can repeat.
- **Row templates for existing rows**: apply one to an empty row, after a row's content, or to many rows at once.
- **Turn a database into a simple table** when it no longer needs views: its rows become an ordinary table of the page.
- A **calendar block** gathering several databases, with a private iCal link for your phone.

See [Databases](../../docs/DATABASES.md).

## Home page, widgets and automations

![Clock, weather, donut and bar chart widgets](../../docs/screenshots/widgets.png)

- A personal **home page** with recent pages, to-dos, favorites, upcoming events and database views.
- **Widgets** in any page: charts, progress bars, countdown, Pomodoro timer, habit tracker, clock and weather.
- **Automations**: when a row is added, a column changes or a date arrives, or on a schedule.
- **Buttons and forms** that add rows, fill in values, create pages from templates or call a webhook.
- **Dates in plain words** (`@tomorrow 9am`) with reminders, by notification and by e-mail.
- **Tasks**: every to-do of every page in one list, by page or by date.

See [Buttons and automations](../../docs/BUTTONS.md).

## Search

- Full-text search in titles and content (Ctrl+K), accent-insensitive, limited to what each person can read, with
  exact phrases between double quotes (`"a thing"`).
- Search inside attached files: PDFs, images and scans (OCR), text files.
- Search inside database values, with filters and saved searches.
- A **command palette** in the same box: type ">" for actions only.
- **Keyboard shortcuts of your own** for search, the sidebar, today's note and quick capture (Ctrl+P instead of
  Ctrl+K, for example), kept with your account.

## Sharing and security

![The share window of a page, with a guest who can comment and the public link](../../docs/screenshots/share-guests.png)

- A private **personal space** for each user, and **shared spaces** with roles: owner, editor, commenter, viewer.
- **Groups** of people, **guests** from outside invited on one page, **public links** with an optional password and
  end date, and **mini-sites** made from a public page. Every access is checked on the server.
- **Two-factor authentication**, **passkeys**, **single sign-on** with Microsoft Entra ID, Google, Okta, Keycloak or
  any OpenID Connect provider, and **SCIM**.
- An **activity log** for administrators, with filters and a CSV export.
- Hardened by default: security headers, a content security policy, limited sign-in attempts.

See [Single sign-on](../../docs/SSO.md) and [Securing your instance](../../docs/DEPLOYMENT.md#securing-your-instance).

## Import, export and backups

- **Import from other tools** through their API, or from Markdown, HTML, Word, text and CSV files: pages,
  databases, relations, rollups, formulas, files and links between pages come along.
- **Export** a page or a space as Markdown, a database as CSV or JSON.
- **Automatic backups** every day or week, to a folder of the server or a WebDAV share such as Nextcloud.

## Phone, desktop and offline

- Works on phones and **installs as an app**, with a toolbar above the keyboard, database rows as cards that open as
  pages, and the choices of a cell (options, people, relations, dates, files) in a sheet from the bottom of the screen.
- **Works offline**: pages already opened stay readable and editable, and changes sync when the connection comes back.
- **Desktop app** for Windows, macOS and Linux. See [Install the desktop app](install-desktop.md).

## Extend it

![The AI assistant's chat beside a page, answering a question about it](../../docs/screenshots/ai-chat-page.png)

- **Plugins**: editor blocks, column types, API routes, scheduled tasks and formula functions. Nootion ships with
  Embeds, Nextcloud, Google Calendar, CalDAV calendars, Ratings, Test management, Map and an AI assistant. Others
  install from a .zip in Administration › Plugins, with no restart.
- **AI assistant** (off by default): summarise, translate, improve or ask about a selection, or ask about everything
  you can read with the pages cited, with your own key or a model on your network. Nothing is sent without a click.
- **REST API** with personal tokens, and a built-in **MCP server** for AI agents: they search, read and write pages and
  databases, attach files, comment, undo their changes, and add columns and views, asking before anything that would
  erase values.

See [Writing plugins](../../docs/PLUGINS.md), [CalDAV calendars](../../docs/CALDAV.md), [AI assistant](../../docs/AI_ASSISTANT.md), [REST API](../../docs/API.md)
and [MCP server](../../docs/MCP.md).

## For administrators

- One container, amd64 and arm64, data in one folder; attached files can go to **S3-compatible storage**.
- A **setup assistant** after the first launch, a **guided tour** for each new account.
- Your **own name and logo** for the instance.
- The interface in **English, French, German, Spanish and Italian**, chosen by each user, and **colour themes**
  each person makes and shares as files.
- A "What's new" window after each update.
