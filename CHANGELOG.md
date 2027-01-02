# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and version numbers follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- References to blocks, and the pages that cite them (#149): a link to a block pasted on its own becomes a short
  preview of its text, kept up to date, that opens its page and shows it, wherever it moved since. A block cited
  elsewhere shows how many times it is cited after its text; a click lists every citation with its line, and goes to
  the line that cites it (text links to the block count too). Blocks and citations are kept in an index, so finding
  them doesn't read every page.
  Only people who can read the block's page see its text: others, and public pages, don't, and a deleted block shows
  *Block not found*. The REST API lists a page's cited blocks (`GET /api/pages/:id/block-references`) and a reference's
  preview (`GET /api/blocks/:id/preview`). Apps older than this version are asked to reload before editing.
  Type `((` and words of a block (or */Block reference*) to find it in the pages you can read and cite it; *Copy
  reference* in a block's menu pastes a reference even over selected text. A page reads all its references in one
  request. Citations in a synced block lead to their line in it. The API finds blocks and gives them an id
  (`GET /api/blocks/search`, `POST /api/blocks/anchor`), and AI agents cite them (`find_blocks`,
  `add_block_reference`); Markdown writes a reference as `[↗ text](…#block-<id>)` and reads it back. The block routes
  are open to API tokens.
- Links to blocks follow them (#149): a block moved to another page keeps its identity, so a link to it (*Copy link*
  in its menu), even shared before the move, leads to its new page and shows it. *Move to…* in the menu of a block, or
  of the selected blocks, sends them to any page found by its title, in this space or another; linked database views
  keep their own views on the way, and comments on their text go with them (replies and resolved ones included), as
  when blocks are dropped on a link to a page. *Undo*, in the bar that says where they went, or Ctrl+Z before the
  page is edited again, brings them back where they were, with their comments, and leaves no copy behind. A link to a block that was deleted, or that you can't read, says it can't be found.
  Copies get blocks of their own: duplicating a page, using a template, sending content through the API (new database
  rows included) or putting back a version or a block from the history no longer gives two blocks the same link: a
  block moved since stays the one links lead to. Copies made before get theirs once, when the server starts, and links already shared
  to them still lead to them. A link still leads to the block when the page it was made in is in the trash, deleted
  for good, or closed to you, as long as you can read the page the block is in now.

### Changed

- Diagrams are drawn with Mermaid 13: same diagrams, with its new look (colours, labels on arrows drawn as tags). A
  mistake in a diagram still names its line. The hand-drawn look and the ELK layout are no longer built in: a diagram
  that asks for them is drawn in the usual look. Dependencies updated, among them Tiptap 3.35.3, Hocuspocus 4.11.0 and
  Nodemailer 11, which refuses a malformed sender address instead of repairing it.

## [6.5.0] - 2027-01-01

### Added

- A database's view tabs can show another database: the "+" after the tabs opens a grid of layouts, then *Another data
  source*, to add a tab showing an existing database of the space, or a new one made next to it. On such a tab, the
  grid makes views of the database it shows, named at the top of the menu. The tab has its own layout, icon, filters
  and sorts; its rows and columns are the other database's, edited with the rights one has there. People who can't
  open that database don't see the tab, which also hides while that database is in the trash and on public links that
  don't publish it. The REST API (`sourceId`, `newSource`) and the MCP tools (`dataSource`) do it too.
- Assistants connected over MCP can add files to a page (#153): the `attach_file` tool uploads an image, a screenshot,
  a PDF, a sound or any document, sent in base64 or as a `data:` URL, and shows it at the end of the page (an image, a
  player, or a file block), or only uploads it and returns the Markdown to place it elsewhere. The server's upload size
  limit applies, and read-only connections don't get the tool.
- Assistants connected over MCP can undo their mistakes (#154): `list_trash` and `restore_page` bring back a page,
  database or row moved to the trash, with its subpages; `list_page_history` lists a page's versions, `read_page` reads
  an earlier one with its `versionId`, and `restore_page_version` puts it back. The current content is kept in the
  history first, and the version put back is marked with the agent's name. Over the REST API, tokens can list a space's
  trash (`GET /api/workspaces/:id/trash`), and reading a version also gives it as Markdown.
- Assistants connected over MCP can take part in a review with comments (#154): `list_comments` reads a page's threads,
  `add_comment` comments on a page or replies in a thread, and `resolve_comment` resolves one, which agents are told to
  do only when asked, so that a remark doesn't disappear before you have checked the change. A comment written or a
  thread resolved with a token shows *via Claude* (the token's name) next to the person's name, in the app and over
  the API (`agent`, `resolvedByAgent`).
- Assistants connected over MCP can reshape a database, not only fill it (#155): `add_column` adds a column (with its
  options, description, formula or prefix), `update_column` renames one, changes its description or formula, and adds,
  renames or recolours options while keeping the others and the cells that use them; `create_view`, `update_view` and
  `delete_view` manage views with their filters, sorts, grouping and hidden columns, given by column and option names,
  and `get_database` now shows those settings. `duplicate_row` copies a row right after it, `move_database_row`
  reorders rows and `add_database_row` takes the row to put the new one after. A locked database keeps its columns and
  views.
- Assistants connected over MCP can delete a column (`delete_column`), change its type or remove options
  (`update_column`), which can erase values for good (#155). The tool first refuses and says how many cells would be
  emptied or converted, and agents are told to ask you before calling again with `confirm: true`; a column without
  values goes at once. Over the REST API, `PATCH` and `DELETE /api/databases/:id/properties/:propId` take a dry run that
  tells the same without changing anything.
- On phones, cells open their choices in a sheet from the bottom of the screen (#157): select, multi-select, status,
  person and relation cells show a full-width list with large rows, without opening the keyboard first. One tap picks
  a single choice and closes the sheet; Done closes a multi-select. The search only appears from 9 options, and a
  "New option" row creates one. Relations keep their search in sight, unfocused. Date and file cells open in the same
  sheet, with large rows and buttons, and the phone's date picker only opens when a date is tapped. Computers and
  tablets are unchanged.
- Databases: a file column can give each row its cover (#164). Tick *Use as page cover* in the column's menu, and the
  first image of each row's cell becomes the cover of its page, of its gallery card and of its public page; PDFs and
  other files are skipped. The cover follows the column whenever the image changes. A row whose cell has no image keeps
  the cover set on its page (or, in a gallery, the first image of its content), and unticking the option brings every
  cover set by hand back. One file column at most holds the option.
- Databases: a row template can be applied to rows that already exist (#165), rows imported from other tools for
  example. An empty row offers its database's templates under its properties, the default one first; a row with
  content gets them from its page's menu or the row menu, and the template's content goes after its own, without
  removing anything. Several ticked rows can get a template at once from the selection bar. The template only fills
  empty cells: values, titles, icons and covers already set are kept. Locked rows and rows that can only be read are
  skipped.
- The app-wide keyboard shortcuts can be changed (My account › Shortcuts): search and commands (Ctrl+K), showing or
  hiding the sidebar (Ctrl+\\), today's note (Ctrl+Alt+J) and quick capture (Ctrl+Alt+N). Click a shortcut and press
  the new keys, Delete removes it, and the arrow puts the default back. They are kept with the account, so they follow
  you on every computer, and the menus and tips show yours. Ctrl+P can replace Ctrl+K, as in other tools; the
  editor's own shortcuts (Ctrl+B, Ctrl+Z…) can't be taken.
- Search finds an exact phrase between double quotes: `"tarte aux pommes"` only finds pages where those words follow
  each other, in that order, while `tarte pommes` still finds every page with both words. A quote left open while
  typing already searches the phrase; curly and « » quotes work too. This also applies to the search of mini-sites.
- The Favorites, the spaces and "Shared with me" in the sidebar fold and unfold with a click on their name, and stay
  that way on this device.
- Databases: view tabs can be dragged to a new place, and each view can have its own icon (an emoji, a library icon or
  an uploaded one), chosen beside its name in the tab's menu, which also has *Move left* and *Move right*. Over the
  API, `PUT /api/databases/:id/views/order` puts the views in a new order.
- Databases: a click on Filter or Sort hides the bar of filters and sorts under the tabs, and shows it again, without
  turning them off; the buttons stay blue while they apply. The view's sorts show as a chip in that bar.
- My account › Language › **Default currency**: the currency columns you create start in that currency, instead of
  the euro. Currency columns can pick among 25 currencies.
- A fourth level of headings, *Smallest heading*: from the "/" menu, `####` followed by a space, Ctrl+Alt+4, or a block's
  "Turn into" menu, with a toggle heading 4 too. Markdown and HTML brought in (imports from other tools, the API, MCP)
  keep their fourth-level headings, where they became level 3, and deeper ones become level 4.
- Several selected blocks can be turned into another kind at once: the menu of their handle now offers "Turn into",
  for text, headings, lists, quotes, callouts or code, in one step that Ctrl+Z undoes. Made into a list, they become
  the items of one list; each keeps its colour and its links, and they stay selected.
- A database inside a page can be turned into a simple table, from its block's menu (**Turn into simple table**): a
  header line with the column names, then a line per row with the text of its cells, in the order and with the columns
  of the view shown. It is confirmed first, since views, filters, column types and the content of each row's page
  don't come along, and the database goes to the trash, where it can be restored. A linked view becomes a table too,
  but leaves its database where it is.

### Changed

- On phones, a database row opens as its own page instead of a side panel that covered the whole screen with less
  than the page has (#156). A link copied on a computer with `?peek=` opens the row's page too, with the database
  behind it, so that going back returns there.

### Fixed

- Changing a text column into a date column no longer erases the dates it can't read (#163). Dates written out in
  full, as other tools export them ("18 October 2018", "October 18, 2018 3:00 PM"), are understood in the five
  interface languages, with a weekday, a time or a period's end; "03/15/2026" is read month first when the column's
  dates can only be read that way. Nothing without a year is invented. Before any change of type, the confirmation
  now says how many values out of how many can't be converted and would be erased. Spreadsheets imported as
  databases read their dates the same way.
- The icon of a currency column follows its currency ($, £, ¥…) instead of always showing €.
- Text highlighted across several lines no longer jumps back to one line when the handle (⋮⋮) of one of them is
  clicked: the blocks it covers become selected, and the menu acts on all of them.
- The side panel, where a database row opens beside its page, comes back where you left it too (#131): going back or
  forward, from one row to another, after a reload and when changing tabs in the tab bar. It came back at the top. A row
  you open from its database still starts at the top.
- A block being dragged can go to the top or the bottom of a long page: the page scrolls when the pointer nears its
  top or its bottom, faster the closer it gets, and with the mouse wheel where the browser lets it through.
- Code blocks: *Wrap lines* shows its label in the block's bar, the sideways scrollbar of a long block shows while the
  mouse is over the code, and selecting past its left or right edge scrolls it.

## [6.4.0] - 2026-12-27

### Added

- Databases: the **Edit** action of the selection bar also changes relation and person columns on every selected row:
  add related rows or people to each row's own, remove some, replace them or clear them; a two-way relation follows on
  the other side (#150).
- My account › Appearance › **Start new pages full width**: the pages, databases, database rows, inbox notes and daily
  notes you create start full width, instead of turning Full width on page after page (#146). Each page can still change
  it in its menu.
- Assistants connected over MCP: a `whoami` tool tells which user the connection acts as (id, name, role) and what it
  can reach, to put itself in a person column or filter a search by author (#147). `update_page` also changes full width,
  the font and a database's description, and the writing tools take the editor's JSON (`content`) for what Markdown
  can't say; `read_page` gives it with `format: "json"`.
- API: the list of a space's pages gives each page's `fullWidth`, `locked`, `font` and `description`, and a new
  database row takes `content` (the editor's JSON) besides `markdown`.

### Fixed

- Desktop app on macOS: the space on the computer opens at launch instead of showing
  `{"error":"not_found","message":"Not found"}` (#151).
- Markdown sent through the API and the MCP tools keeps callouts (`> [!note]`, or a quote starting with an emoji),
  `<details>` toggles, `==highlights==` and `<u>underline</u>`, as the import from files already did: a page exported
  as Markdown and sent back keeps its layout (#145).
- MCP: `read_page` shows the cell values of any database row; in a database of more than 1000 rows, those past the
  first thousand looked like ordinary pages (#148).

## [6.3.1] - 2026-12-25

### Fixed

- Opening a page never deletes blocks the app doesn't know any more. A window opened before a plugin was installed (or
  updated) removed that plugin's blocks from the page for everyone as soon as it showed it; it now fetches the plugins
  again and shows them. Blocks of a plugin that was uninstalled are kept as placeholders instead of being deleted, and
  blocks from a newer version of Nootion leave the page read-only until it is reloaded. Same in synced blocks.
- Dragging a callout, a quote or a toggle by the handle beside its first line moves the whole block. That line used to
  leave the block alone, as plain text: the callout then disappeared, and a toggle's title left an untitled toggle
  behind it.
- Dragging the only block out of a column removes the column it leaves empty; with a single column left, its blocks
  take the columns' place, as Backspace in an empty column already did.
- The search of the block menu's **Turn into** finds each kind of block by its English name and other words too, as the
  "/" menu does ("callout" finds the highlighted block), and ignores accents.
- Phones: the cards of a table view can be selected (#143). A long press ticks a card, taps then tick or untick others
  instead of opening them, and the selection bar (edit, select all, delete) shows above them.

## [6.3.0] - 2026-12-24

### Added

- Blocks under a block of text (#139): Tab puts any block under the block of text above it, Shift+Tab takes it back out,
  to write notes as an outline. The parent looks like ordinary text and takes its children along when it is moved,
  copied or deleted; turning a child into another kind of block (code, a heading, a list) keeps it under its parent. The
  arrow left of a parent (or Ctrl+Enter in it) folds its children away; as with toggles, folding is remembered on each
  device and doesn't change the page for others. Pages imported from other tools keep their indented blocks.
- Edit selected rows at once (#133): rows ticked in a view get an **Edit** action, to give them all the same value of a
  column. Checkbox, select and status columns are set, multi-select columns can add, remove or replace options, and any
  of them can be cleared. Automations run for each row.
- Select cards in board, gallery, list, calendar and timeline views too (#134): a box on hover, a long press on touch
  screens, or Shift+click, with the same selection bar as tables (edit, select all, delete, Escape to clear).
- Automations on a page (#132): a page that isn't a database, such as the inbox, gets automations (⋯ › Automations) with
  a "A page is added under this one" trigger: created there, captured into the inbox (quick capture, sharing to the app,
  API, assistant) or moved there. On the inbox, it sends each captured note to another service as it arrives (n8n,
  Zapier, Home Assistant…). `{{page.content}}` gives the page's content in Markdown, and a webhook without a body sends
  it too.
- Signed webhooks: a **Sign the request** box in the webhook step adds the [Standard
  Webhooks](https://www.standardwebhooks.com) headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
  Administrators create, replace or remove the signing secret in Administration › Security; it is stored encrypted and
  never appears in a button. A step that asks for a signature fails when the server has no secret, instead of sending an
  unsigned request.
- Table columns, from their menu: **Freeze up to this column** keeps the first columns in view when the table scrolls
  sideways, **Insert left / right** adds a column beside it, and **Duplicate property** copies it with its settings and
  values (a two-way relation's copy is one-way). **Wrap content** shows the whole content of a column on several lines.
  Freezing and wrapping are set per view.
- Property descriptions: the ⓘ next to a property's name says what it is for; the description shows on hover of the
  column header and of the property on a row's page.
- Callouts take any icon: a click on the icon opens the page icon picker, with emojis, images uploaded on the server, a
  new **Icons** tab of about 300 sober line icons in the colour of the callout's text, or no icon at all.
- Scrollbars are thin, rounded and in the theme's colours, shown when the mouse is over what scrolls. My account ›
  Appearance › Scrollbars offers "Shown on hover" (default), "Always shown" or "Hidden". Phones and tablets keep their
  own.
- Resting the mouse on a link shows where it leads: the address of a web link, or the page (icon, title and parents) of
  a link to a page, with a button to copy the address and, on an editable page, one to edit the link.

### Changed

- The page header stays at the top while scrolling (#135), on computers too: the breadcrumb and the page's buttons no
  longer leave with the content.
- Checkbox columns are only as wide as their box (#136), with the icon alone in their header (the name shows on hover)
  and centred boxes. Columns whose width was already set keep it.
- Links take the colour of the text around them, with a soft underline, instead of bright blue; links to pages underline
  only their title.
- Tasks and its home widget list only planned to-dos: those with a date, a repeat or a mention of you (or one of your
  groups). A line says how many checkboxes are left out, and an **Every checkbox** option, remembered on the device,
  lists them all again. `GET /api/tasks?planned=1` does the same for scripts.
- Reordering the options of a select or status column: the grips are always shown, and the option lifted follows the
  pointer while the others slide aside, as table columns do. A status option can be dropped first or last in any
  category, an empty one too.
- The database view toolbar can show icons only (untick "Show the names of the tools" in the view's ⋯ menu), and the "N
  hidden" button of a table header can be removed, then brought back from the view's Properties menu.
- An app left open while the server was updated (a browser tab, the desktop or Android app) can no longer edit pages: it
  asks to be reloaded. Its older editor would have deleted the kinds of blocks it doesn't know yet. The desktop app and
  the server it syncs with now have to be up to date both: an older one is refused, with a message saying which.

### Fixed

- Opening a page with hundreds of code blocks no longer freezes the editor (#137): each language is loaded once for the
  whole page, and a language that can't be downloaded (offline) is no longer requested again and again.
- Full-text search finds words in nested lists, quotes, table cells and callouts (#138): their text was glued to the
  text of the blocks they hold ("Start" + "0001" gave "Start0001"). Existing pages are indexed again in the background
  after the update.
- Android app: a server on the local network (a NAS at 192.168.1.20:3000, for instance) timed out on Android 17, though
  the phone's browser reached it. Android 17 now asks apps for the Nearby devices (local network) permission: the app
  asks for it on first launch.
- Going back or forward (#131), reloading the app or changing tabs in the tab bar shows a page where you left it. It
  came back at the top, or scrolled as far as the page you were leaving. Links still open pages at the top.
- Typing a page's title on a slow connection no longer loses letters: the answer to an earlier save put the older title
  back over what had been typed since. A row's title changed just before closing its side panel is saved too.
- Closing a row opened beside the page no longer leaves a step in the history: one press of the back button leaves the
  page, instead of two.
- The sidebar remembers which pages are unfolded after a reload, and unfolds down to the page you open from a link or
  the search.
- Going back or forward closes the window open over the page (search, image or PDF viewer, confirmation…), which stayed
  over the next page. A quick capture you have started typing stays.
- Coming back to a page finds the words typed in the search box of its database views. A new visit starts without them.

### Security

- Public button forms run only the steps that were approved. A form acts with the rights of the person who made its
  link; its link now keeps a fingerprint of the approved steps and questions. When someone else changes them, the form
  is paused ("This form does not exist or is no longer open") until a person approves the steps again from the button's
  settings, and the form then acts with that person's rights. Saving your own button approves its steps, so nothing
  changes for you. The link settings say whose rights the answers use. Only that person can remove the password or the
  end date without approving the steps again, and guests can no longer create, approve or delete a form's public link.
  Existing links approve the steps their button has at the first start after the update.
- Public pages and the server's template gallery show a synced block from another page only if everyone who can edit the
  published page can read it. Otherwise "No access to this content" is shown in its place.
- An invitation no longer works once its author has lost the right to make it (access to the page removed, account
  deactivated, administrator role withdrawn). The pending invitations of a deactivated or demoted account are deleted.
- Duplicating a row, or creating one from a row template, keeps its two-way relation links only to databases you can
  edit.
- A recurring template or an automation no longer copies a template into a page that some of the template's editors
  can't edit: it stops and names them, and such a recurrence can't be saved.
- In live editing, a mention is always credited to the person who wrote it, and a reminder can no longer be set for
  someone else.
- Updating is recommended.

## [6.2.0] - 2026-12-22

### Added

- Spreadsheet-style keyboard in tables (#125): arrow keys move from cell to cell (Ctrl/Cmd + arrow to the edge),
  Home and End along the row, Enter or F2 edits, Enter saves and Escape cancels without leaving the cell. Typing a
  letter starts editing the cell with it, or searches the options of a select, multi-select or status cell. Space or
  Enter ticks a checkbox and presses a button. The table is a single Tab stop: Tab walks along the row, then on to the
  next one.
- Fill cells by dragging: a small blue handle at the bottom right of a cell copies its value to the cells it is
  pulled over, up or down the column, as in a spreadsheet. The cells to fill are outlined, Escape gives up. Every
  column you can type in has one; computed columns don't.
- Search a view (#126): a magnifier in the toolbar of every database view filters its rows as you type, on top of the
  view's filters and sort, in every layout and on phones. It looks in the title, text, URL, e-mail and phone columns and
  the names of the options chosen; every word must match, case and accents ignored. The search isn't saved in the view.
- Reorder the options of a select, multi-select or status column (#123): up and down arrows and a grip in the column
  settings, and on a computer a grip on each option of a cell's menu. The new order shows everywhere (cell menus, board
  groups, filters), and cells keep their option. A status option dragged onto another category joins it.

- Android app: a **Switch server** button, in the sidebar, on the sign-in page and in the command palette, goes back to
  the list of servers. Before, only the system back button did. The server picker of the Android app now speaks only of
  servers.

### Changed

- Moving a table column is smooth: the whole column lifts and follows the pointer, the others slide aside to show where
  it will land, and it glides into place on release. The table scrolls along near its edges and Escape puts the column
  back. Nothing moves when the system asks to reduce motion. A column can now be dropped in the last place too.
- Option menus of select, multi-select and status cells (#122): the options already chosen are listed first, the arrow
  keys move through the options down to "Create", and Enter ticks the highlighted one or creates what was typed. The
  search field no longer runs the spellchecker or autocorrect.
- The search field of a cell's menu stays against the cell when the menu opens above it, on the bottom rows (#124).
- Administration has one page per section (#121), each with its own address (`/admin/sso`, `/admin/backups`…) to
  bookmark or send. `/admin` opens on Users, and old links (`/admin#sso`) lead to the new page.

### Fixed

- Android app: the page no longer goes under the status bar or the navigation bar (#127). Since Android 15, the header
  sat under the clock and the bottom of pages under the navigation buttons.
- Image viewer on touch screens: pinching an image away from its centre keeps the pinched spot between the fingers,
  instead of sliding the image away (#120).

### Security

- Several access checks of the server were tightened, around guests and API tokens, desktop sync, live editing, the
  first setup and single sign-on. Updating is recommended.
- Single sign-on finds and creates accounts from the `email` claim only, no longer from sign-in names such as
  `preferred_username` or `upn`. A provider that sends no `email` claim still signs in accounts already linked to it,
  but no longer makes new ones (see [docs/SSO.md](docs/SSO.md)).
- A connected app (an AI assistant, for example) that does nothing for 90 days has to be allowed again.

## [6.1.0] - 2026-12-18

### Added

- Rename a PDF from its preview (#112): a pencil next to its name, in the block and in the full-screen view, renames
  the file (the name it downloads under) and the title of the blocks that show it, in every page you can edit. A
  block given a title of its own keeps it. Enter saves, Escape cancels; an empty name is refused and the extension
  stays. Scripts can do it too: `PATCH /api/attachments/:id` with `{ "filename" }`.
- Delete attached files (#115): **Delete file** in the menu of an image, video, audio, PDF or file block, and a button next
  to each file of a file cell, remove the file from the server along with the block (or from the cell), after a
  confirmation. Refused while another page, a cover, a template… still shows the file: the message says where. Files
  nothing shows any more (deleted blocks, emptied cells, images dropped before they were placed) are deleted on
  their own after 7 days, unless an older version of a page still shows them. Scripts can do it too:
  `DELETE /api/attachments/:id`.
- Audio block (#116): `/audio`, or a sound uploaded, dropped or pasted in a page, plays in the page with play/pause,
  seek, time, volume and a speed button (1× to 2×), plus a download button. MP3, M4A, WAV, OGG, Opus, AAC and FLAC,
  whatever name the browser gives them; a sound sent without a type is recognized by its extension. `.m4a` and
  `.wav` files are now served inline, by parts, instead of downloading. Sounds already in file blocks play there too.
  Imports turn audio blocks from other tools, `<audio>` tags and sounds linked alone on their line into audio blocks.

### Fixed

- Phones and tablets: tapping a link in an editable page opens it (#110), as a click does on a computer: a page of the
  site in the app, another site in a new tab, an attached file in its viewer. Before, the tap put the caret in the
  link and opened the keyboard. A long press still puts the caret in the link to edit it.
- Image viewer on touch screens (#108): two fingers zoom the image (up to 6×) instead of the whole page, one finger
  moves it once zoomed, a double tap zooms on that spot or back out, and a swipe down closes the viewer. A tap on an
  image opens it (on an editable page, a first tap selects it and a second one opens it).
- Images open full screen on locked pages too (#109): a click on an image of a locked page could open nothing.
- PDF preview on phones (#114): two fingers zoom the pages (50 % to 300 %) around the pinched spot, and the zoom − and +
  buttons are shown on small screens.
- Opening a PDF or an image full screen takes the caret out of the page (#111): the phone's keyboard no longer stays
  over the preview, and typing no longer writes into the page behind it (Safari, Firefox and the macOS app too).
- Links to attached files (`/api/attachments/…`) open like the file's block (#113): a PDF in the viewer, an image in
  the image viewer, other files downloaded. Before, they sent the app back to the home page and broke Back (in the
  installed app especially), or opened the browser's sign-in page from the desktop app.
- An uploaded page icon in an inline link to a page is aligned with the text again (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Docker image: the 6.0.0 image was never published, because its build crashed while emulating arm64. Each platform
  is now built on a machine of its own kind, and 6.0.1 brings the image for both amd64 and arm64.

## [6.0.0] - 2026-12-16

### Added

- Value block for dashboards and KPIs (#97): "/value" shows one figure of a database, large. Either a calculation over
  the rows of a view (count, sum, average, median, min, max, % checked…, the same as a table's footer) or the value of
  one row's property (a formula or a rollup included). Each tile has a label, an icon, three sizes, a color, and
  colors by threshold (e.g. red below 0, green from 1,000). With a date column it draws a small curve per day, week,
  month, quarter or year (as a running total if wanted, for a balance) and the change since the previous period, in
  green or red (a fall can be good news). Tiles update live as rows change. The demo page and the Budget template show
  some.
- The demo page ("Discover Nootion") is now written in German, Spanish and Italian too, not only French and English.
- Charts: average, minimum or maximum of a column besides the sum, dates grouped by day, week, month, quarter or year,
  a running total for lines and columns, and a title of their own.
- Name a page as soon as it's created (#93): a new page opens with the cursor in its title, its text selected (a
  template's title, for one), from the sidebar, the command palette, the template gallery or a database's new row; the
  "/page" command opens the subpage it makes too. A personal setting, on by default, in My account > Appearance and
  in the guided tour.
- Database pages: hide the properties of a row opened as a page (#98). Each property can be set to *Always show*,
  *Hide when empty* or *Always hide*, from its name on the page or from its column menu; hidden ones go under
  "N more properties". My account > Appearance and the guided tour choose how properties show (shown, folded or
  hidden), and a row's page can choose for everyone from its ⋯ menu. Public pages follow the same choices.
- Databases: the Properties menu of every view adds a property and opens each property's settings (rename, type,
  options, delete). Phones, where a table shows as cards without a header, had no way to do it.
- Drag blocks into a subpage: one block, or several selected ones, dragged by their handle onto the link of a
  subpage (or of any page) in the editor move to the end of that page. Ctrl+Z brings them back. A page that can't take
  them (no right to edit it, locked, a database) leaves them where they were and says why.
- Nextcloud videos in video blocks: paste a Nextcloud public share link and the video plays straight from Nextcloud,
  for everyone who opens the page, public pages included, with any Nextcloud server. With the Nextcloud plugin on, its
  button in an empty video block picks a video and copies it into the page. For plugins, `registerFileSource` now
  receives `accept` ("video/" in a video block).
- An Android app for Googlebooks (Intel and Arm), published with the Windows, macOS and Linux installers: it connects
  to Nootion servers like the desktop app, keeps several of them and reopens the last one.
- The "What's new" window shown after an update is now in your language (French, German, Spanish or Italian), not only
  in English. Older releases that were never translated stay in English.
- My account > Diagnostics: the app's last 20 starts on this device (opened, reloaded, back after being unloaded in
  the background), with the page shown and the last gesture just before. Kept on the device only; a button copies it
  to attach to a bug report.

### Fixed

- Phones: pull to refresh no longer reloads the app when a finger moves down a little while tapping at the top of the
  sidebar or of a page (#95).
- macOS desktop app: confirmations (delete a database column, a view, rows, a comment…) now open in a dialog of
  the app's own. The macOS window showed no dialog at all and took it as a "Cancel", so the action never happened
  (#103).

## [5.0.1] - 2026-12-14

### Fixed

- Graph on phones and tablets: two fingers pinch to zoom the graph and one finger drags it, without the page itself
  zooming (Firefox on Android, installed app included). Lifting a finger during a pinch carries on panning, and a
  pinch no longer opens the page under a finger (#96).
- Sidebar on phones: tapping a page or a favorite no longer sometimes reloads the whole app instead of opening it
  (Firefox on Android, installed app included). On touch screens the rows are no longer dragged, and a link of the
  app dropped where nothing takes it is no longer opened by the browser. Favorites are put in order with up and
  down arrows there instead. Pages are still moved from their "…" menu (#95).
- Databases on phones: the row of view tabs and the toolbar no longer widen the page, which then scrolled sideways;
  each now scrolls inside its own strip (#94).

## [5.0.0] - 2026-12-11

### Added

- PDFs in pages: an attached PDF shows its pages where it is, and opens on the whole screen to read, zoom, and
  select words to highlight (four colours), comment on (a thread in the page's comments, showing the file and its
  page) or quote in another page (with a link back to the passage). Highlights are listed beside the file with their
  comments. Editors can hide a PDF's pages; everyone can turn them off in My account › Appearance.
- Public forms on databases: the "Form" button of a database makes a page anyone with its link can fill in, each
  answer becoming a new row. Questions are the database's columns (title, text, number, date, select, checkbox, link,
  e-mail, phone…) with their own wording, a line of help and "required"; a question can be asked only when an earlier
  answer says so. After sending, a thank-you page (its own title and text, "send another answer") or another address.
  The form can be paused, protected by a password and an end date, and shown inside another site. Robots filling a
  hidden field are thanked and ignored. Administration › Forms lists the forms and turns them off.
- Restore one block from the history: in a page's history, a deleted block (paragraph, heading, list item…) shows
  "Restore this block", which puts it alone back into the page, next to the blocks that surrounded it, and a changed
  block shows "Go back to this text", which puts its older wording in place of the new one. The rest of the page
  stays as it is, and the page as it was before is kept as a version. It can be turned off in My account ›
  Appearance.
- AI assistant: questions on everything one can read. At the top of the chat of the ✨ button, "Everything" asks about
  all the pages, databases and rows the person may read: the server looks for the passages that answer the question
  and sends only those with it, and the answer cites the pages, a click opening them while the chat stays open. The
  passages are found by words, and by meaning too when an administrator chooses a service for it (Ollama on your
  network, OpenAI or a compatible server, Mistral AI or Voyage AI). Rights are checked at each question. It can be
  turned off in the plugin's settings.
- Mini-sites: under its public link, a page and its subpages can be published as a small website (documentation,
  public wiki, portfolio). The site has its name and the server's logo above a search box (titles and text of its
  pages; "/" or Ctrl+K) and the list of its pages, a trail above each page and links to the previous and next pages,
  its own colour, and a title, description and preview image for the cards shown where its address is shared. It can
  have a domain of its own, pointed at the server. The public link's password and end date still apply.
  Administration › Mini-sites lists the sites and turns sites, or their domains, off.
- Filterable graph: the graph keeps only the pages of one space, or the rows of a database with a tag (an option of a
  select or multi-select column) and the pages linked to them. The local graph shows only the pages around one page,
  1 to 3 links away: right-click a dot in the graph, or "Local graph" in the menu of a page or in the command palette
  (that entry can be turned off in My account › Appearance). The filters are kept in the address.
- Template gallery: "More templates…" on an empty page, or "Template gallery" in the command palette (to make a new
  page in the chosen space), opens a gallery of templates, by kind and with a search box. It comes with seven
  ready-made templates written in each person's language: project tracking, CRM, meeting notes, wiki, journal,
  reading list and budget, each with its databases, views, row templates and a few example rows. The template pages
  of one's spaces are there too, and those administrators share with the whole server: "Share with the whole server"
  in the banner of a template page offers a copy of it to everyone, even without access to the page, and sharing it
  again updates the copy. A template is exported as a `.nootion-template.json` file (page, subpages, databases, rows
  and attached files, without the people in cells) and imported from one as a template page of a space, to carry it
  to another server. Administration › Templates lists the templates of the server (renamed, described, downloaded or
  removed there), imports files for everyone, and turns off the ready-made templates or the whole gallery.
- Daily notes, off until each person turns them on (My account › Appearance, the command palette or their card in the
  guided tour): "Today's note" in the sidebar, Ctrl+Alt+J (⌃⌥J on a Mac) or the command palette opens the page of
  the day, made the first time under a Journal page in the personal space and titled with the date in each person's
  language. Above its title, "Previous note" and "Next note" go to the nearest days written, and a calendar of the
  month marks the days with a note and opens (or makes) the note of any day. New notes can start from a page template
  chosen at the bottom of the calendar. The note stays that of its day when its title changes, and the day is the
  one of the person's device.
- Colour themes: everyone can make their own in My account › Themes, from a background, a text colour and an accent,
  on a light or dark base; borders, hovers, grey text and the shades of the accent all come from them. Six ready-made
  themes to start from (Sepia, Mint, Lavender, Midnight, Forest, Plum), and the whole page shows the theme while it is
  being changed. Themes are saved on the account; the one in use is chosen on each device and applies at once on the
  next visit. A theme is exported as a small `.nootion-theme.json` file and imported from one, to share it with
  other people. Printing stays on white paper.
- Databases: a row opens in a side panel, beside the page, instead of leaving it: from "Open" in a table, a card of a
  board, gallery or list, the calendar, the timeline or the row menu, in a database's page as in a view inside a
  page. The panel shows the row's icon, title, properties and content, all editable, slides in from the right and
  closes with its » button, Escape or a click on the page beside. Its buttons open the row as a full page or in a new
  tab, and Ctrl/Cmd-click on "Open" still opens it in a new tab. The address keeps the row shown (`?peek=`), so the
  back button closes it. On phones, the panel takes the whole screen. Public pages keep opening rows as pages.
- Fonts of pages: each page chooses its font from its menu (•••), with "Ag" tiles: Default, Sans, Serif, Mono and
  the fonts added by administrators. Administration › Fonts sets the default font of every page and adds fonts for
  the whole server: a font file (WOFF2, WOFF, TTF or OTF, up to 5 MB) or a font installed on the computers, by its
  name. Public pages show the page's font too, and the desktop sync carries it. A page whose font is removed goes
  back to the default one. Code keeps its monospaced font.
- Boards: dragging a card is animated. The card follows the pointer lifted (tilted, with a deeper shadow), a dashed
  place opens where it would land and the other cards glide aside to make room, and it settles softly once dropped,
  or glides back if the drag is cancelled. A card can now also be dropped between two cards, in its column or another
  one, when the view has no sort. Nothing moves when the system asks to reduce motion.
- "CalDAV calendar" plugin (`/caldav`): syncs a database with a calendar of any CalDAV server (Radicale, Nextcloud,
  Baïkal, iCloud, Fastmail, Infomaniak, Synology…), both ways, like the Google Calendar plugin. Each person connects
  their own account (an app password where the service asks for one); the administrator can set one server for
  everyone, which may be on the local network (Radicale next to Nootion…). Changing an event from Nootion keeps its
  place, alarms and guests. See docs/CALDAV.md.
- Plugins: `net.request` accepts any HTTP method, WebDAV ones (`PROPFIND`, `REPORT`…) included.
- Installing a plugin from Administration › Plugins: "Install a plugin (.zip)" unpacks the archive aside, checks it
  (paths leaving its folder, links, size, manifest) and adds the plugin without restarting, off until turned on.
  An archive of a plugin already installed updates it and keeps its settings. Plugins added this way can be
  uninstalled from their row. `PLUGIN_INSTALL=off` turns this off.
- "Look for new plugins" in Administration › Plugins reads the plugins folder again, for plugins copied or removed by
  hand, without restarting. The page shows where that folder is.
- Desktop app: the menu Nootion › Open plugins folder opens the folder of the "On this computer" plugins.
- Graph: a "Database rows" box, off by default, adds the rows of the databases as orange dots, each tied to its
  database by a dotted line. Subpages of a row hang from it, mentions of a row link to it, and a relation cell links
  the two rows it joins. The API gives them with `GET /api/pages/graph?rows=1`.
- My account: a menu to reach each of its sections, as in Administration (a list on the left on wide screens, a row
  of tabs at the top on phones). Its sections become cards; links to a section (`#import`, `#email`, `#api`…) still
  open on it.

### Changed

- TypeScript 6 and lucide-react 1 (the icons), emojibase-data 18, @fastify/rate-limit 11, and the other dependencies
  up to date (mermaid, nodemailer, jose, vite…).

### Fixed

- Databases inside a page: the "Open" button of a table row (and the database's own links) showed blue and
  underlined, like a link in the text; they are grey, as in the database's page.
- Databases inside a page: dragging a board card to another column shows only that card under the pointer, no longer
  the whole database, and no longer selects the database block. The same goes for calendar entries and table rows.
- Database tables: a long link in a URL, e-mail or phone column no longer spills over the next columns; it is cut
  with an ellipsis inside its cell, stays clickable, and shows in full on hover (#90).
- Administration, My account: a link to a section (`/admin#sso`) stayed on it only until the cards above it grew
  with their data, which pushed it down. The section is now kept in view while the page loads, until the person
  scrolls or clicks.

## [4.4.0] - 2026-12-06

### Added

- Searching photo libraries for page covers: "Change cover" gets an Openverse tab (free licences, no key needed,
  on by default) and, once an administrator saves a key in Administration › Cover images, Unsplash and Pexels tabs.
  Searches go through the server, so the keys never reach browsers, and answers are kept an hour. The photographer
  is credited at the bottom of the cover, with links (and the licence, for Openverse). Licences that forbid
  commercial use are left out unless an administrator allows them.
- A cover chosen from Openverse or Pexels, or pasted as a link, is copied into the page's files: it shows offline
  (desktop app, offline mode) and doesn't break if the photo disappears. Unsplash photos stay links, as Unsplash's
  API rules require, and Unsplash is told when one is used.
- Desktop app: a loading screen while the app opens (the logo, a progress bar and what it is doing, in light and
  dark), instead of a blank window. After a few seconds it says to wait a moment, and when a server is slow to answer
  it offers to choose another one.
- Desktop app: the launcher, its loading screen, the menus and the window title are translated into German, Spanish
  and Italian. They follow the system's language among the five of the web app, English otherwise.

### Changed

- The file of a cover that is removed or replaced is deleted when nothing else shows it (the page's content or
  history, another page's cover), so that covers tried and dropped don't fill the storage.
- web-push 4 for reminder notifications, and cross-spawn 7.1 or later everywhere (a critical advisory,
  GHSA-ghv9-86vm-4v8m, flagged the version the lockfile had). Other dependencies and CI actions are up to date.

### Fixed

- Database rows can be mentioned like pages: typing "@" and a few words of a row's title offers it, with the name
  of its database beside it. (#81)
- A mention copied and pasted (in the same page, another page or another tab) stays a mention of that page or row,
  imported ones included, instead of turning into a plain web link opening in a new tab. (#81)
- Desktop app on Windows: nothing could be moved by dragging (blocks by their handle, pages in the sidebar, board
  cards, calendar days, timeline bars, database rows, tabs). The window took every drag for itself, to receive
  dropped files, and the page never got it. Files dragged from the Explorer now drop into the page, as in a
  browser. (#80)
- Administration › Groups said « No {name} » when there was no group yet. It now says that there is no group yet, in
  every language.

## [4.3.1] - 2026-11-28

### Added

- A website with the documentation, searchable: https://btronquo.github.io/Nootion/ (built from `docs/` and
  published by GitHub Pages).

### Fixed

- In a bulleted or numbered list, the handle shown on hover ("+" and the dots) covered the bullet or the number of
  the line. It now sits left of it, at every level of a nested list.

## [4.3.0] - 2026-11-25

### Added

- Tabs of open pages, as in a web browser (optional: Account › Appearance, or "Show the tabs" in the command
  palette; wide screens only). A bar over the content lists the open pages: a click shows one, its cross or a middle
  click closes it, and following a link changes the current tab. Ctrl+click (⌘+click) or a middle click on a link of
  the app opens it in a new tab behind the current one, as does "Open in a new tab" in a page's menu in the sidebar
  (the browser's new tab becomes "Open in a new window").
  Tabs are dragged to reorder them, and a page dragged from the sidebar onto the bar
  opens where it is dropped. Right-click a tab to pin it, duplicate it, or close the others or those on its right:
  pinned tabs stay on the left, show only their icon and keep their page (a link followed from one opens in another
  tab). The tabs are remembered on the device for each account, and the installed app reopens the last one shown.
  The guided tour presents them (wide screens) with a button to turn them on right away.

### Changed

- The macOS desktop app is signed and notarized by Apple: it opens without the "unidentified developer" warning.

### Fixed

- A long property name in the list above an opened database row was cut after a dozen characters, with no way to
  read it. It now goes on a second line, and the whole name shows on hover there, in the table headers and on cards.
- A person picked in a person cell showed as "User" until the page was reloaded: their name now shows at once, in
  every language.

## [4.2.0] - 2026-11-24

### Added

- Branding: administrators give the app their own name and logo (Administration › Branding). The name replaces
  "Nootion" in the interface and e-mail texts, the browser tab and the installed app; the logo (PNG, JPEG, WebP, GIF
  or SVG, up to 1 MB) becomes the favicon, the home screen icon, the logo at the top of the sidebar and on the sign-in
  page, and heads e-mails (raster images only, since many mail apps don't show SVG). The server writes both into the
  page and its manifest, so they show before any script runs, and the logo is part of backups. A discreet "Powered by
  Nootion" stays under the custom name; texts about the software itself (version, updates, desktop sync) keep its
  real name.
- Several blocks can be selected at once, to copy, cut, paste over, delete, duplicate or move them together: draw a
  rectangle from the margin of the page, press Escape while typing (then Shift+↑/↓ to add blocks), Shift+click
  another block, or press Ctrl+A twice. Dragging the handle of one of them moves them all, and a click on it opens a
  menu for all of them (colour, copy, cut, duplicate, move, delete). Typing doesn't replace them. Details in
  [docs/EDITOR.md](docs/EDITOR.md#selecting-several-blocks).

### Changed

- The interface moves more smoothly, with one set of short durations and curves everywhere (120 to 240 ms, nothing
  moves when the system asks to reduce motion). Putting the sidebar away (or bringing it back) slides it while the
  page glides over, instead of jumping; sub-pages unfold in the sidebar, as does the content of an opened toggle; the
  formatting toolbar rises from the selected text, and the colour and plugin menus pop in. Buttons, links and menu
  entries change colour softly on hover. The handles beside a block fade in, and a dragged block shows where it will
  land with a soft blue line. A page that loads shows grey lines where its title and text will be, rather than an
  empty screen. The comments panel slides in from the right and back out when closed, and the page scrolls smoothly
  to where a link, the table of contents or a comment takes it.

### Fixed

- After cutting text or blocks, a click elsewhere followed by Enter or Ctrl+V sometimes acted where the cut had been:
  the browser hadn't told the editor about the click. The editor now takes the cursor the browser shows before a key,
  a paste, a cut or a copy.

## [4.1.0] - 2026-11-18

### Added

- Images can be resized and arranged in the page. On hover (or after a first tap on a touch screen), an image shows a
  handle on each side to set its width, kept in the page, and a bar to align it (left, centre, right), add a caption,
  comment on it, crop it (free or 1:1, 4:3, 16:9, 3:4: the file itself is kept whole, so a crop can be changed
  later), see it full screen, download it, go back to its original size or delete it. A commented image shows a
  badge that opens its thread. Captions are exported to Markdown and come with images imported from other tools.

### Fixed

- Desktop app on Windows: "On this computer" opens again. The local space no longer stops at start with
  "EISDIR: illegal operation on a directory, lstat 'C:'" in server.log: the app now gives the built-in server its
  folders in the usual Windows form (`C:\...`) rather than the `\\?\C:\...` form Node can't start from (#50).
- Desktop app: the server picker showed "Nootion for desktop 3.5.0" whatever the version installed, and the local
  space believed it ran 3.5.0, so its "What's new" window missed the notes of later versions. The app now takes its
  version from the same place as its installers.

## [4.0.0] - 2026-11-17

### Added

- Database pages are easy to tell apart: a database shows a small database mark in the corner of its icon (or the
  database icon when it has none) in the sidebar, favourites, the breadcrumb, search and the command palette, the
  home page's lists and backlinks. Under its title, a "Database" badge explains, when clicked, that such a page holds
  rows rather than free text, and how to write around it (a page showing it with "/linked view"). Below it, a
  description of a few lines ("Add a description…"), kept by the desktop sync, shown on public links, and filled in
  from the database's own description when importing from other tools. Enter in the title moves to it. Migration
  0050 adds `pages.description`.
- Guided tour for new accounts: about ten cards, each with a small drawing, a short text and the keys to press,
  show what Nootion can do (blocks and "/", databases and their views, equations and Mermaid diagrams, synced
  blocks, the command palette and quick capture, tasks and dates written in words, working together, the AI
  assistant when it is on, imports, PDF and the apps), then "Open the examples page". It can be skipped, is shown
  once, and comes back from "My account › Demo page" ("Take the guided tour again") or the palette ("Guided tour of
  Nootion"). Guests and accounts from before don't get it. Arrow keys move through it; on phones it opens from the
  bottom.
- Setup assistant for administrators: right after creating the first account, a full-screen assistant goes through
  the main settings one step at a time, each step being the matching section of Administration: language and the
  server's address and file storage, e-mail, sign-in and security (adding a passkey, single sign-on, webhooks),
  backups, the AI assistant, the other plugins, and the team (invitations, guests). Every step can be skipped and is
  saved at once; a summary says what is set and leads back to what isn't, then the guided tour starts. "Finish
  later" leaves a card at the top of Administration to resume it; Administration and the palette open it again at
  any time (`/admin/setup`). Migration 0049 adds `users.tour_pending`.
- AI assistant, an optional plugin (off by default): once an administrator turns it on and gives a key (Anthropic,
  OpenAI, Mistral) or the address of a model on the network (Ollama, or a server compatible with OpenAI's API), the
  bar over selected text gets "✨ AI" with "Summarise", "Translate to…", "Improve the writing", "Continue" and
  "Ask…" (on phones, a ✨ button in the bar above the keyboard). The answer is written as it comes in a panel under
  the passage, which stays highlighted, then "Replace", "Insert below" (or "Insert" for a continuation), "Try again"
  or "Discard"; Markdown of the answer becomes real blocks. A round ✨ button at the bottom right of pages opens a chat
about the page being read (suggestions such as "Summarise this page" or "What is left to do?"), each answer with
"Insert in the page" and "Copy"; readers of a page may chat about it too. DeepSeek, OpenRouter, Groq and other
services compatible with OpenAI's API work with their address and key. Nothing leaves the server without a click, only the
  selection is sent, and the menu and the panel say where the text goes. The key is kept encrypted and only the
  configured address may be on the local network. Settings for the model, a daily limit per person, and guests
  (refused by default). See [docs/AI_ASSISTANT.md](docs/AI_ASSISTANT.md).
- Plugins can add entries to the menu of a selection (`registerSelectionMenu`), with a panel under the passage that
  replaces it or inserts after or below it, add a round button at the bottom right of pages that opens a panel beside
  them (`registerPagePanel`), send a route's answer as it is written (`nootion.stream`, read in the
  browser with `nootion.fetch`), turn Markdown into page blocks (`nootion.markdown`), and read an outside answer as it
  arrives (`net.request(url, { stream: true })`). See [docs/PLUGINS.md](docs/PLUGINS.md).
- German, Spanish and Italian interfaces, besides English and French: every text, the e-mails and the server's
  messages, with dates, numbers and plurals in the language's own format, emoji names in the icon picker and form
  validation messages. Dates written in words in a page are understood in all five languages whatever the one chosen
  (`@morgen um 9 Uhr`, `@el próximo viernes`, `@domani alle 15`, `@erinnere mich Freitag`), and so are yes/no words
  when a column becomes a checkbox or a CSV is imported (`ja`, `sí`, `vero`). A language may now be partly
  translated: the menu shows its progress ("Polski (62 %)") and the missing texts appear in English, one by one.
  Plural forms follow each language's rules (`few`, `many`… for languages that have them). `pnpm i18n:check` lists
  per language the missing texts and the ones to fix (placeholders, plural forms, texts removed from English), and
  runs in the CI. Adding a language is described in [docs/TRANSLATING.md](docs/TRANSLATING.md).
- Passkeys: in "My account > Passkeys", "Add a passkey" (after typing the password) saves one with the device's
  fingerprint, face or screen lock, a password manager or a security key. Passkeys are listed with their name, when
  they were added and last used, and whether they are synced to other devices; they can be renamed and removed. On
  the sign-in page, "Sign in with a passkey" needs no e-mail, password or code: a passkey counts as both steps of
  two-factor authentication, and the password still works beside it. Passkeys need HTTPS and the address set in
  `APP_URL`: elsewhere the button doesn't show and My account says why. Disabled accounts, forbidden guests and
  SSO-only rules apply as for a password; each challenge works once and for 5 minutes.
- Groups of people: in Administration › Groups, administrators make groups (Marketing, Accounting…) and choose who is
  in them. A shared space is opened to a group from its members list (as editor, commenter or viewer, never owner),
  and a page is shared with a group from the share window, with its subpages, as with a person. Everyone in the group
  gets that access at once, and loses it when taken out; someone's access is the best of their own and their
  groups'. Typing `@` and a group's name in a page tells everyone in it who can read the page, and a to-do with
  `@group` shows in their tasks. With SCIM, the company's directory makes and fills groups itself (`/Groups`), marked
  "From the directory". Guests are never in a group and don't see groups. Migration 0047 adds the tables and two
  views, `effective_workspace_members` and `effective_page_permissions`, which the permission checks read.
- Activity log for administrators, in Administration: who signed in (and failed to, with the reason; with a password,
  a passkey or SSO), shared what with whom or with which group, invited a guest, made or changed a public link,
  exported a page or a space, downloaded a backup, moved to the trash or deleted, changed a role, a space member, a
  group or a setting, added a passkey, created an API token. Each line keeps the
  person's name, the page or person concerned, a few facts (role, settings changed, never their values when secret)
  and the address; page content is never written. Filters by family, person, words and days, "Show more" page after
  page, an export of the filtered lines as CSV (spreadsheet formulas made harmless), and "Keep the log" for 30 days to
  forever (one year by default). Migration 0048 adds the `audit_events` table.
- Attached files in S3-compatible storage (AWS S3, MinIO, Garage, Backblaze B2, Cloudflare R2…), for larger
  instances: set `FILES_S3_BUCKET`, the keys and, outside AWS, `FILES_S3_ENDPOINT`. The data folder stays the default
  and nothing changes for people: uploads, downloads with byte ranges (videos), copies of pages and templates,
  exports, imports, search in files and sync all go through the bucket, and access is still checked by Nootion.
  `FILES_S3_REDIRECT=true` sends browsers to a link signed for 5 minutes instead of streaming through the server;
  `FILES_S3_PREFIX` lets several instances share a bucket. `node dist/files-move.js to-bucket` (or `to-folder`)
  moves existing files, and can be run again. Backups then hold everything but the files, with a note saying which
  bucket has them. See "Attached files in S3-compatible storage" in docs/DEPLOYMENT.md.
- Synced blocks: the same content in several pages, edited from any of them and updated live in all. "Turn into
  synced block" in a block's menu, then "Copy synced block" and paste it elsewhere; or "/synced" to make a new one or
  show one already used. A thin frame and "Synced in 3 pages" show on hover, with the list of those pages. Removing a
  copy leaves the others; "Unsync" turns a copy into ordinary blocks. People who can't read the page where it lives
  see "No access to this content". Its content is a hidden page under that page, so history, permissions, the trash,
  offline use and the desktop sync work as for any page. Search and backlinks lead to the page where it lives;
  exports, public pages and the Markdown of the API write its content out; the import from other tools keeps synced
  blocks synced instead of copying their content.
- Guests: people from outside invited on one page. In the share window, "Invite a guest" takes an e-mail address and
  an access (can view, comment or edit); the person gets a link by e-mail (or the link to send another way), creates
  a guest account and sees only that page and its subpages, under "Shared with me", which is their home. Guests have
  no space of their own, can't be added to a space, see in the people lists only those the page is shared with, and
  can't make API tokens, connect apps, import, share or publish pages; the server refuses all of it. Pending
  invitations are listed in the share window and can be cancelled. Administration has a "Guests" list, with the pages
  each one sees, "Make a member" (they get a personal space and keep their shares) and a setting to forbid guests
  (pending invitations stop working and guests are signed out until it is on again). With SSO, people without an
  invitation can arrive as guests instead of members.
- Public links with a password and an end date: under the address in the share window, "Ask for a password" and
  "Stops working" (never, after 1, 7 or 30 days, or on a date). Visitors type the password once per browser, for that
  link only (the page, its subpages, its files and databases); changing it asks them again. After the end date the
  link shows "This link has expired", and its owner sees it greyed with "Extend by 7 days". Public forms of buttons
  get the same two options. Passwords are hashed like account passwords, and wrong ones are limited to 10 a minute
  for each link.
- Linked views: "/linked view" shows an existing database in any page, with filters, sorts and views of its own that
  don't change the database's views (for example the "Tasks" database in each project page, filtered on that
  project). Rows, columns and access stay those of the database; the title leads to it. The page's editors may change
  the linked view's views even if they only read the database. Its views go with the block: kept 30 days after it is
  deleted (undo, history), copied with the page when it is duplicated or made from a template, carried by sync, and
  exported by the API and CSV export like the database's.
- Equations in LaTeX: `/equation` (or `$$` and a space on an empty line) adds a centred block, and `$…$` typed in a
  line becomes an inline equation when the closing `$` is typed ("$5 and $10" stays text). Click an equation, or
  select it and press Enter, to edit its LaTeX with a live preview that explains mistakes. Equations show on public
  pages, in print, in the history and in the dark theme, and search finds them by their LaTeX. Markdown export writes
  `$…$` and `$$…$$`, and the import reads them back, as well as ` ```math ` blocks; the import from other tools now
  keeps their equations (it used to turn them into LaTeX code blocks), from their API and from their HTML exports.
  The drawing library (KaTeX) is downloaded the first time a page shows an equation, and runs without `trust`: no
  links nor HTML from an equation.
- Locking a page or a database, from the page's menu ("Lock page") or the command palette. A locked page shows a
  padlock at the top and its content, title, icon and cover are read-only for everyone until someone who can edit it
  unlocks it (a click on the padlock). A locked database keeps its columns, views and row templates while its rows
  can still be added and filled in. The server refuses the changes too: the API answers 423 and the live editor
  opens the page read-only, including for people who already had it open. The lock travels with the desktop sync.
- Sub-items and dependencies between the rows of a database, in the ⋯ menu of its toolbar ("Organise rows").
  Sub-items add "Parent item" and "Sub-items" columns: tables show sub-items indented under their parent, folded or
  not, with the share of them done (`1/3`); a matching sub-item keeps its parents in view when filtering; a row's page
  lists its sub-items with a progress bar and "Add a sub-item" (also in the row menu). Dependencies add "Blocked by"
  and "Blocking" columns: the timeline draws an arrow from each row to the rows waiting on it (red when they overlap),
  a row's page says what it still waits on, and, if chosen, moving the end of a row's date moves the rows it blocks by
  as many days. A row has one parent at most, and loops are refused. Both are ordinary relations of the database to
  itself, so filters, rollups, formulas and the API work with them. See [docs/DATABASES.md](docs/DATABASES.md).
- Tasks: one list of every to-do still unchecked in the pages you can read ("Tasks" in the sidebar, under
  Notifications). Grouped by page, or by date (overdue, today, next 7 days, later, no date) from the first date
  written in each to-do; filters for a space, the to-dos mentioning you and those with a date. Checking a box in the
  list checks it in its page, live for everyone who has it open (a repeating to-do moves on as in its page); clicking
  the text opens the page at that to-do. "Done lately" lists what was checked in the last 7 days, to undo a mistake.
  A "Tasks" widget shows the first ones on the home page (new home pages get it) or in any page. To-dos are read
  from the pages as they are saved; existing pages are read once after the upgrade.
- Text colour and highlight on a selection: the selection toolbar (and the editing bar on a phone) has an "A" button
  with the nine colours blocks already have, for the text and for a highlight behind it. Ctrl+Shift+H highlights in
  yellow. Colours show on public pages and in the history, go through the API, and the import from other tools keeps
  the colours of text it used to drop. In Markdown, highlights are written between `==`.
- Import from files, in "My account › Import", from the import button of a space or from a page's menu ("Import
  files"): drop Markdown, HTML, Word (.docx), text or CSV files, or a zip of them (a folder of notes, an export from
  another tool). Folders become pages with their subpages ("Page.md" beside a "Page/" folder, or "Folder/Folder.md",
  is that folder's page), a CSV becomes a database whose rows get the pages found beside it, images and files are
  copied, and relative links and `[[wiki links]]` between the files become links between the pages. Markdown keeps
  its front matter (title, icon, tags), callouts (`> [!note]`), toggles and underlines; the editor's own export reads
  back as it was. The import runs in the background with its progress, lists what it imported differently, and can
  be undone as a whole: everything it made goes to the trash. Archives are unpacked with size limits and no path
  leaving them (`IMPORT_MAX_MB`, 500 MB by default).
- Search in database values: searching "Dupont" also finds the invoice whose "Customer" cell says Dupont, shown as
  "Invoices › INV-12" with "Customer: Dupont · Status: Paid" under it. Text, number, select, status, person, link,
  e-mail, phone, file and ID columns are searched; renaming an option or a column is followed. Filters under the search
  box narrow the results: space, type (pages, databases, database rows, files), a database, author, edited since; with
  filters and no words, the latest changed pages that match are listed. A search with its filters can be saved under a
  name: saved searches are listed when the search box is empty. The API and the MCP server's search take the same
  filters.
- Resizable columns: a bar shows in the gap between two columns side by side; drag it to share the width between
  them, double-click it to give every column of the row the same width again. Widths are kept with the page, shared
  with everyone editing it, and ignored on a phone, where columns are one under the other. Columns are a little
  further apart, for the bar. The import from other tools keeps the widths of resized columns.
- Gallery cards size: small, medium or large (in "Properties"). There are as many cards in a row as fit in the width
  of the database, so a gallery in a narrow column shows fewer, smaller cards.
- Command palette: Ctrl+K (⌘K) still finds pages, and the same box now lists actions too, with their shortcut:
  new page or database (in the open page's space, or another one), quick capture, a subpage, go to Home,
  Notifications, All pages, Graph, Trash, My account or Administration, theme and language, and the open page's own
  actions (share, favorite, comments, history, full width, duplicate, move to, copy link, export, print). Typing ">" first
  lists actions only; matching ignores accents, and the most recently used actions come first. With nothing typed,
  the saved searches are listed under the actions.
- Code blocks are coloured by their language: choose it from the menu above the block (searchable, about 35
  languages), or leave it on "Auto" and the language is guessed as you type. "Plain text" turns colours off. A copy
  button and a "Wrap lines" switch sit next to it; long lines otherwise scroll sideways. Each language is downloaded
  the first time a block uses it, so pages without code load nothing more. Tab indents inside a code block. Public
  pages show the colours too, and blocks imported from other tools or from Markdown keep their language.
- Mermaid diagrams: `/mermaid` adds a diagram, and any code block set to "Mermaid" (or imported with that language,
  from Markdown fences or other tools) draws it under its source. The source shows while the cursor is in the block
  and hides when you leave it, leaving the diagram alone; click the diagram or "Edit" to change it. The drawing
  follows typing, keeps the last good one while the source has a mistake, and says on which line the mistake is.
  Flowcharts, sequence, class, state, Gantt, pie and the other Mermaid diagrams work, in the light and dark themes.
  Public pages show the diagram only, and printing puts the diagram on paper instead of its source. The library is
  downloaded the first time a page shows a diagram, and runs in strict mode (no HTML nor scripts in labels).
- Print and save as PDF, from the page menu ("…") or with Ctrl+P (⌘P): only the page is printed, without the
  sidebar, buttons or handles, on white even with the dark theme. Toggles are open, databases show all their rows
  (not only the first batch) and only the view shown, rows and blocks are not cut across two sheets, and the address
  of links is written after them. A new sheet can start before each heading 1, or each heading 1 and 2. The PDF is
  made by the browser ("Save as PDF" printer), so nothing more runs on the server.
- Date range filters: "is between" picks a first and a last day on a calendar, and "is relative to today" follows
  the current date (this week, this month, this year, the past 7 days, the next 2 months…). "Is", "is before",
  "is after"… also show a calendar.
- Simpler filters: "+ Filter" opens a searchable list of columns and adds a chip above the rows (Date: This week,
  Amount: > 100…). Click a chip to change its condition and value, in a small panel that opens smoothly. Chips all
  apply together; rules combined with "and" / "or" live in the advanced filter, at the bottom of the same list.
  Filters made by earlier versions show up as the advanced filter.

### Changed

- The gallery looks closer to what other tools show: wider covers, titles on up to two lines, softer cards, and a
  "New page" card as tall as the others at the end.

### Fixed

- Locking a page or a database in the desktop app didn't lock it on the server after the sync (unlocking did).
- Activity log: lines written in the same millisecond (a group taken out of a page right before someone is taken out
  of the group…) could be listed in either order. Their ids now follow the order they were written in.
- Clicking a block's dots to open its menu emptied the page (since equations came in, not in a released version).
- In a subpage, the breadcrumb showed the internal code of a parent page's uploaded image icon instead of the image.

## [3.6.0] - 2026-11-12

### Added

- Moving pages between spaces, with their subpages: drag a page onto another space's tree or onto its name in the
  sidebar, or choose the space in "Move to…" (right click). Handy to sort a Notion import, or to write a draft in
  your personal space and share it by moving it into a shared one. A confirmation says who will gain or lose access;
  content, history, attached files, comments, direct shares and public link are kept. Only owners and editors of
  both spaces can do it. A later Notion import keeps updating moved pages where they are, and leaves alone those its
  author can no longer edit. The desktop app follows moves made on the server (it refuses them in synced spaces).
- Status columns, as in Notion: one choice among options sorted into three categories (To do, In progress, Done),
  starting with Not started / In progress / Done. Options can be renamed, recolored, added to any category or moved
  to another; filters, sorts, groups, boards and charts follow the categories' order. A board picks a status column
  first. The Notion import keeps status columns and their categories (they used to become select columns), and
  turns the ones an earlier import made into selects back into status columns.
- "Last edited by" columns: who changed the row last (a cell, its title or its content), else its author.
- ID columns: rows are numbered 1, 2, 3… in the order they were created, with an optional prefix (TASK-12). New and
  duplicated rows get the next number; a number is never given twice.
- Phone columns: the number is a link that calls it.
- Percent columns can be shown as progress bars.
- The Notion import brings these too: phone numbers, IDs (with their prefix and numbers) and "Last edited by" (when
  the person has an account here), instead of texts or nothing. A new import upgrades the columns an earlier one
  imported as texts.

### Fixed

- Editing a database row template through the API (`PATCH /api/databases/:id/rows/:templateId`) answered with an
  error 500, although the change was saved.
- The map block (Map plugin) showed "Access blocked" instead of OpenStreetMap's tiles: they are now requested with
  the site's address, as OpenStreetMap's tile usage policy asks.

## [3.5.0] - 2026-11-11

### Added

- Repeating to-dos: "Repeat" in a to-do's block menu (every day, week, two weeks, month, year, or on chosen days).
  Checking it moves the first date written in it to the next time it is due, keeping its reminder; it stays checked
  until that day, then unchecks by itself. A loop after the text shows that it repeats.
- Automations on a schedule: every N days, weeks (on some days) or months (on a day), at a time in a time zone,
  from a day and until an optional last one. Their steps add rows, create pages or call webhooks. A time missed
  while the server was off still runs once, within a day.
- Formulas in automation and button steps: `{{= dateAdd(prop("Due"), 1, "weeks")}}` is computed as a formula column
  of the row would be. A task can repeat as in Notion: when its status becomes Done, move its due date on and set
  the status back. A formula that fails stops the steps, with its message in the automation's runs.
- Videos in pages (`/video`): a YouTube, Vimeo, Dailymotion, Loom, PeerTube, Twitch or Google Drive link plays in
  the site's own player (YouTube's without cookies until played), and a video file (MP4, WebM) uploaded or dropped
  in a page plays in the browser's. A video link pasted alone on an empty line becomes a video. Notion videos are
  imported as videos, and attached files can be played from any point (HTTP ranges).
- Images open full screen when clicked, in pages, columns and public pages: arrows, swipe or the keyboard go through
  the page's images, a click shows a large image at full size, Esc closes. Alt+click still selects the image.
- A desktop app for Windows, macOS and Linux (`apps/desktop`, built with Tauri): type the address of a Nootion
  server, keep several servers and switch between them from the menu. It reopens the last server at start, keeps you
  signed in, and opens links in the default browser. Its installers are attached to each release.
- The desktop app can also keep a Nootion space on the computer, with no server: "On this computer" starts Nootion in
  the background and signs in at once, without an account to create.
- Sync between the desktop app and a Nootion server: link spaces of a server from *Sync*, and they stay on the
  computer, usable without a connection, with changes from both sides merged (latest change of each field and cell,
  page text merged). Attached files and comments come along, with their authors.

### Changed

- The Notion import's report lists what was imported differently, line by line: the page or database, the column or
  block, the file's name, and a link to it in Notion, to check everything before deleting the Notion workspace. The
  list can be downloaded as a CSV file.

### Fixed

- Files linked from another site in a Notion file column showed a missing message in the import report.
- The block handle no longer covers a callout's emoji.
- The map block (Map plugin) showed "Access blocked" instead of OpenStreetMap's tiles: they are now requested with
  the site's address, as OpenStreetMap's tile usage policy asks.

## [3.4.0] - 2026-11-10

### Added

- Formulas speak Notion 2: lists `[1, 2, 3]`, method calls (`prop("Name").upper()`), variables with `let()` and
  `lets()`, and `map`, `filter`, `find`, `findIndex`, `some`, `every` and `sort` with `current` and `index`. A
  relation's pages give their columns with `current.prop("…")`, for example
  `prop("Invoices").filter(not current.prop("Paid")).map(current.prop("Total")).sum()`. New functions: `at`,
  `first`, `last`, `reverse`, `unique`, `flat`, `includes`, `split`, `median`, `test`, `match`, `replaceRegex`,
  `replaceAllRegex`, `repeat`, `padStart`, `padEnd`, `name`, `sign`, `cbrt`, `exp`, `ln`, `log10`, `log2`, `week`,
  `fromTimestamp`, `dateRange` and `id`, plus the constants `pi` and `e`. The Notion import keeps these formulas
  as formulas instead of freezing their values (only `link()` and `email()` still are).
- Two-factor authentication: in the account settings, signing in with a password can also ask for a 6-digit code
  from an authenticator app (Microsoft Authenticator, Google Authenticator, 2FAS, Aegis…), set up by scanning a QR
  code. Ten single-use recovery codes sign in when the phone is lost, and can be renewed. Administrators see who
  has it on and can turn it off for someone who lost both. Signing in through SSO is not affected.
- API tokens can read and write comments and set recurring templates, as [docs/API.md](docs/API.md) said they
  could: `/api/pages/:id/comments`, `/api/comments/…` and `/api/pages/:id/recurrence`. So can they change, pause and
  delete automations, list the icons and read and fill the inbox (with a token that reaches the personal space).
  An automation saved with a token can only add rows or pages in the spaces the token reaches.
- Documentation: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (how the code is laid out), a "Securing your
  instance" chapter in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), linking accounts in [docs/SSO.md](docs/SSO.md),
  webhooks and the local network in [docs/BUTTONS.md](docs/BUTTONS.md), hotfixes and image publishing in
  [CONTRIBUTING.md](CONTRIBUTING.md), features grouped by theme in the README.
- Plugins get `nootion.net.request`, an http(s) request that refuses the server's own network unless allowed.
- "What's new" window: after an update, each person sees the release notes of the versions they haven't seen yet,
  once, taken from this changelog (shipped in the image, so it works without internet access). New accounts don't
  get it, nor development builds.
- Database rows work as in Notion: a right click on a row (or a click on its ⋮⋮ handle) opens a menu to add it to
  the favorites, change its icon, open it (here or in a new tab), copy its link, duplicate it (Ctrl+D) and move it
  to the trash (Del), with a search field and when it was last edited. With several rows selected, the menu
  duplicates or trashes all of them. On hover, a "+" on the left of a row adds a new row right below it, and the ⋮⋮
  handle drags the row to reorder it (in a view without a sort; in a grouped table, dropping it in another group
  changes its group). The table shows each row's icon before its title.
- "Test management (QA)" plugin, off by default: test cases, test runs and results as in TestRail or Qase, kept in
  four ordinary databases (test cases, products, test runs, results) that the "/test run" block creates in one
  click. A run takes some suites and priorities, and can cover several products at once (PC, Xbox, PlayStation…):
  the block shows a grid of cases and products where each result is set with a click or the keys 1 to 5, with a
  comment, a ticket, who tested it and when. Tickets can be Azure DevOps work items, given by their number:
  the block links to them and shows their title and state. See [docs/QA.md](docs/QA.md).
- "Map" plugin, off by default: the "/map" block (`/carte`) shows the rows of a database as pins on an OpenStreetMap
  map, from a "Place" column (a new column type holding coordinates) or from latitude and longitude columns. It
  creates a "Places to visit" database in one click, searches addresses, towns and monuments (Nominatim), adds a
  place where one clicks or from a search, moves a pin by dragging it, shows only some statuses, goes to the user's
  position, lists the nearest places within a chosen distance, and opens in full screen. Each pin links to its row
  and to directions. See [docs/MAP.md](docs/MAP.md).
- Plugins can ship files (a library, styles, images) in an `assets/` folder, served at
  `/api/plugins/<id>/assets/…`.
- Plugin blocks receive `pageId`, the page they are in (null on public pages).
- Drawing block (`/drawing`, `/dessin`), like a sketch in Google Keep or a small Miro board: pen, highlighter,
  line, arrow, rectangle, ellipse, eraser, select and move, 10 colors (dark mode included) and 4 thicknesses, undo
  and redo (Ctrl+Z / Ctrl+Shift+Z). The drawing is saved with the page, scales to the width of the screen and its
  height can be changed by dragging its bottom edge. The whiteboard button opens it in full screen, on a canvas with
  no edges: move around with two fingers, the middle button, Space + drag or the hand tool, zoom with Ctrl + wheel or
  a pinch. On a phone, a finger scrolls the page and draws on the whiteboard; a pen draws everywhere. A drawing can be
  downloaded as SVG, and the Markdown export includes it as an image.
- Text boxes in drawings: with the T tool, click where the text goes and type (Enter for a new line, Escape or a
  click elsewhere to finish). The color and thickness set its color and size; click a text with the T tool, or
  double-click it, to change it, and move it with the selection tool. The text of drawings is found by the search.

### Fixed

- Notion import: "Import again" can also import the pages that didn't change in Notion, so that pages imported
  by an older version get what the import does better now (columns side by side, covers…). Image icons are
  copied as custom icons instead of being left out. A callout keeps every block inside it (headings, lists, links
  to pages), not only its paragraphs, and stays without an emoji when it has none in Notion; its paragraphs are
  shown one under the other instead of side by side.
- The export of the personal space was always named "Espace personnel", whatever the language.
- Dragging inside a widget of a page (the map) up or down follows the pointer again: the block handle used to give
  the whole page a false pointer position while it was over a widget.
- The handle left of a drawing, a widget or a database placed inside a to-do or a list stays on that block when the
  pointer moves towards it, instead of jumping to the to-do around it.
- The block handle follows the page when it scrolls, instead of staying beside another block (in an empty column,
  for instance).
- In columns, the handle of a line of text stays on it when the pointer is on its first line or moves towards the
  handle, instead of jumping to the whole columns block.

### Security

- Link previews ("Embeds" plugin) could be pointed at the server's own network with an IPv6 form of a local address
  (`http://[::ffff:7f00:1]/`). Local addresses are now recognised however they are written, and the address is
  checked as the connection is made (so a name can't change between the check and the request).
- Button webhooks no longer call addresses of the server's local network, unless an administrator allows it in
  **Administration › Security** (the button editor says which applies). On a public form, the answers can't change
  the server a webhook calls, and people without an account aren't told why a webhook failed.
- A personal API token limited to some spaces could list the pages of the user's other spaces through
  `GET /api/pages/all` and `GET /api/pages/graph`. Both now stay within the token's spaces.
- The server refuses to start in production with the example `APP_SECRET` of `docker-compose.yml`, which now reads
  `APP_SECRET`, `APP_URL` and `TZ` from a `.env` file next to it (copy [`.env.example`](.env.example)). An existing
  `docker-compose.yml` keeps working as it is.
- Single sign-on: an e-mail address the provider marks as not verified no longer links an existing account or makes
  a new one. Linking existing accounts by their address is now a setting of the SSO administration (on by default),
  with a warning about when to turn it off. The page opened after signing in is checked more strictly.
- Security headers on every answer (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS over
  HTTPS) and a Content-Security-Policy for the interface: only scripts served by Nootion run. Public pages and forms
  can still be shown inside another site. `CONTENT_SECURITY_POLICY=off` leaves the policy out.
- `X-Forwarded-*` headers are only believed from a reverse proxy on the server itself or its private network, so a
  visitor can't choose the address the sign-in limit counts. `TRUST_PROXY` changes this (see
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
- An account that got twenty wrong passwords in fifteen minutes has to wait, wherever the attempts come from.
- The user directory no longer gives every account's name and e-mail address to everyone: people see those they
  work with (members of their shared spaces, people of the pages shared with or by them). Someone else is added to
  a page or a space by typing their exact e-mail address. Administrators still see everyone.
- Updated nodemailer (6 to 10), drizzle-orm and @fastify/static, which had known vulnerabilities. CI now runs
  `pnpm audit` on what ships in the image, and Dependabot proposes updates every week.
- "Link" cells refuse addresses that run code (`javascript:`, `data:`…) and only link web, mail and phone addresses.

## [3.3.0] - 2026-11-03

### Added

- The sidebar can be resized by dragging its right edge, as in Notion (from 200 to 480 pixels, remembered per
  browser); clicking the edge puts it away. With the keyboard: focus the edge, then the arrows.
- A click on the dots left of a block opens its menu, as in Notion: turn it into another kind (text, headings,
  lists, to-do, quote, callout, code), duplicate, move up or down, comment or delete it, with a search box.
  Ctrl+D duplicates the block the cursor is in, and Ctrl+Shift+Up/Down moves it.
- Blocks can be colored from their menu: the text, or the background, in Notion's colors (dark mode included).
- "Copy link to block" in the block menu: the link opens the page scrolled to the block, which is shown for a moment.
- The block menu says who last edited the block, and when.

## [3.2.1] - 2026-11-03

### Fixed

- Drop-down lists (roles, view settings…) are readable in dark mode on Windows: their options were light text on a
  white background.
- Opening a page no longer shows a scrollbar for a split second, shifting the content sideways.

## [3.2.0] - 2026-11-03

3.1.0 was tagged on the code of 3.0.0 by mistake: its changes come with this version, listed below.

### Added

- Single sign-on (SSO) with any OpenID Connect provider (Microsoft Entra ID, Google Workspace, Okta, Keycloak…),
  set in Administration > Single sign-on: "Sign in with Microsoft" on the sign-in page and on invitations, existing
  accounts linked by their address, new accounts for invited people, some domains or everyone, sessions limited
  to 12 hours by default, and passwords that can be turned off (except for administrators).
  SCIM lets the provider create accounts, keep them up to date and disable people who leave. See
  [docs/SSO.md](docs/SSO.md).
- The version running shows at the bottom of the sidebar. When a newer release is out, administrators see a ⚠ next
  to "Administration" and a notice in Administration with a link to what's new, which they can hide until the next
  release; "Check now" looks right away. `UPDATE_CHECK=false` turns the check off.
- E-mail, set by administrators in Administration > E-mail, through an SMTP server or Resend, with a test e-mail:
  - reminders, mentions and comment replies are also sent by e-mail; each user picks which in My account;
  - an invitation made for an address is sent to it;
  - "Forgot your password?" on the sign-in page sends a link (valid an hour, once) to choose a new password.
- A demo page, "Discover Nootion", given to each new user on their first visit: every kind of block, a "Projects"
  database with its six views, a subpage and all the widgets, filled with made-up data. It is an ordinary page to
  delete; "Create the demo page" in My account makes a new one. `DEMO_PAGE=false` turns it off.
- Widgets in the "/" menu, for dashboards and home pages:
  - Chart: the rows of a database view by status, month, person… as bars, columns, a line or a donut, counting rows
    or adding up a number column.
  - Progress bar: of the year, month, week or day, of the rows checked in a database, or towards a goal of your own.
  - Countdown to a date and time, ticking every second.
  - Pomodoro timer, with short and long breaks, a chime, and the time left in the tab's title.
  - Habit tracker: a grid of days as on GitHub, with the current streak; tick today in one click.
  - Clock (any time zone) and weather with the next days' forecast (from Open-Meteo, asked by the browser).
  - Quote of the day, from a set of classics or from a database of your own.
  - Image carousel, with uploaded images or addresses, changing on its own or by hand.
- The page's top bar tells when it was last edited ("Edited at 14:32", "Edited yesterday at…", the full date on
  hover), and shows "Saved" for a moment once your changes are on the server.
- Date ranges and times in databases, as in Notion: the date editor has an end date and an "Include time" switch, for
  things that last several days or have a start and end time. The calendar shows them as one bar across the days,
  with the start time on the first day and the end time on the last ("14:00–15:00" when on one day).
- "All pages" in the sidebar: every page and database you can open, with where it is, who made it and when it
  changed, to search by title, filter by kind or space, and sort.
- "Graph" in the sidebar, as in Obsidian: every page as a dot, with lines for the links and mentions between pages
  (dotted for subpages). Hover a page to light up its links, click to open it, zoom and drag to look around.
- The sidebar can be put away, as in Notion: « at its top, or Ctrl+\ (⌘\ on a Mac). It then shows over the page while
  the menu button or the left edge of the window is hovered; a click on the menu button keeps it open again.
- A new icon picker: every emoji, by category, with a search in your language, recent ones and "Random"; and your
  own images ("Custom" tab), uploaded once and shared by everyone on the server.
- Nicer to-do boxes, as in Notion: a bit bigger, blue with a check that pops in when checked, and the line through
  the text fades in.
- Block handles in the editor, as in Notion: hovering a block shows "+", which adds a block below it and opens the
  "/" menu, and the dots, which move the block (or a list item) by dragging, or select it with a click.
- A menu on each page of the sidebar, opened by right-clicking it or with its "…" button: add to favorites, copy
  link, duplicate (with its subpages), rename, move to another page, move to the trash, open in a new tab.

### Fixed

- "Saving…" above the editor only shows when a save takes more than a second and a half (a slow connection),
  instead of flashing at each change.
- The sidebar shows the pages others add, rename, move or delete in a shared space (or share with you) right away,
  without reloading the page.
- On phones, the bottom of the sidebar (My account, Administration) no longer hides under the browser's toolbar;
  My account also links to the administration for administrators.

## [3.1.0] - 2026-10-31

Tagged on the code of 3.0.0 by mistake; its changes are in 3.2.0.

## [3.0.0] - 2026-10-31

### Changed

- Moving a page moves its link with it: out of the old parent page, to the end of the new one, as in Notion.
- Calmer interface: dialogs fade and rise in, and fade out when closed; menus and popovers pop in; pages fade in
  when you move between them; buttons respond to a press. Everything is off when the system asks for reduced motion.
- Dialogs put the cursor in their first field, and Escape closes them even when the focus is elsewhere.

### Added

- Google Calendar without the administrator: when no OAuth client is set in Administration, each person can paste
  their own Google OAuth client in the block (the redirect URI to authorize is shown there).
- Plugins can add column types to databases: the plugin draws and edits the cells, which keep a text that filters,
  sorts and exports like one. The new built-in **Ratings** plugin (off by default) adds a "Rating" column of one to
  five stars.
- Automatic backups (Administration): the full backup every day or every week at a set time, to a folder of the
  server (a NAS share) or a WebDAV folder such as Nextcloud, keeping the last N copies. "Back up now" tries it at
  once, and the page shows how the last one went.
- Mention people in a page: type "@" and their name. They get a notification (in the app, and on their devices) if
  they can read the page, listed with the comment ones in "Notifications".
- "/table of contents": links to the page's headings, kept up to date, that scroll to them.
- Quick capture: "Quick capture" in the sidebar, or Ctrl+Alt+N (⌘⌥N on a Mac), drops a note in your inbox, a page of
  your personal space made for it. The first line is the title. The installed app also takes what you share to it
  from other apps (a link, a text), and has a "Capture" shortcut on its icon. File a note by moving it, from the
  sidebar or its menu. Agents can add to it too (`capture_to_inbox`).
- Recurring templates ("Repeat" on a template): make a new page from a page template, or a new row from a row
  template, every N days, on some days of the week, or on a day of the month, at a chosen time. New pages go in a
  page of your choice; new rows can get the day in a date column. The template shows when it runs next.
- Database automations ("Automations" above a database): when a row is added, when a column changes (or takes a
  given value), or when a date arrives, run steps on the row, the same steps as buttons. For example "Status set to
  Paid → fill in the payment date with today". They can be paused, and their last runs are listed with any error.
- Comments: select text and comment on it, or comment on the whole page, from the comments panel. Threads have
  replies, can be resolved and reopened, and follow their passage as the page is edited. People with the
  "commenter" role can take part. Type "@" to mention someone: they get a notification, as do the others in the
  thread when it gets a reply. "Reminders" in the sidebar becomes "Notifications" and lists them too.
- A new subpage gets a link at the end of its parent page, as in Notion (from the sidebar, the API, the MCP server
  or a button). It is an ordinary link: remove it if you don't want it.

## [2.0.1] - 2026-10-30

### Fixed

- Nootion opened at a plain http address (e.g. `http://nas.local:3002`): inserting a button, calendar or columns
  block, adding options to a column and copying links no longer fail (the browser only offers `crypto.randomUUID`
  and the clipboard API on https or localhost).

## [2.0.0] - 2026-10-30

### Added

- Google Calendar plugin: syncs a database with a Google calendar, both ways, every minute (`/google calendar`):
  rows with a date become events, and events created, moved or deleted in Google change the database. Each person
  connects their own Google account (OAuth; the administrator creates the OAuth client once). See
  [docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md).
- "My account › Connected services" lists each person's accounts on other services used by plugins (Nextcloud,
  Google Calendar), with a button to disconnect them. Plugins add theirs with `connectedAccount`.
- Plugins: `request` (call Nootion's API as a user, with their rights), `redirect` and `appUrl`.
- Nextcloud plugin: each person connects their own Nextcloud account (Nextcloud's login page, or an app password),
  then picks files to copy into a page (`/nextcloud`) or a "File" column, or inserts a link that opens a file or
  folder in Nextcloud (`/nextcloud link`). Browse folders, search by name, thumbnails. App passwords are stored
  encrypted and revoked on disconnecting. See [docs/NEXTCLOUD.md](docs/NEXTCLOUD.md).
- Plugins: `userSecrets` (encrypted data per user, such as an account on another service), `attachments.create`
  (attach a file to a page), `binary` (send an image from a route), and in the browser `registerFileSource`
  (another place to pick files from, offered in the "/" menu and in "File" columns) and `ui` (the app's dialog
  and buttons). See [docs/PLUGINS.md](docs/PLUGINS.md).
- Buttons: a block in pages (`/button`) and a column type in databases that run steps when clicked: add a row to a
  database, change the current row, create a page (from a template or not), open a page or a link, call a webhook.
  Steps use variables (`{{today}}`, `{{user}}`, `{{row.<column>}}`, `{{form.<field>}}`…) and run with the rights of
  the person clicking. A button can first open a form (text, number, date, choice, checkbox, person), and that form
  can get a public link to collect answers from people without an account. See [docs/BUTTONS.md](docs/BUTTONS.md).
- MCP server: Claude or another AI assistant can search, read and write pages, and create, query and fill
  databases, as you, within the spaces you choose and read only or read and write. On claude.ai and Claude's apps,
  Nootion is added as a custom connector: Claude opens a Nootion page where you choose its spaces and access
  (OAuth 2.1). Claude Code and other agents can use a personal token. See [docs/MCP.md](docs/MCP.md).
- Versions of a page written through the API or by an agent are marked with the token's name in the page's
  history ("via Claude"), and "My account" lists what apps and agents changed.

## [1.2.0] - 2026-10-30

### Added

- Favorites: a star in each page's header adds the page to a "Favorites" section at the top of the sidebar
  (also in the phone drawer). Favorites are per user, reordered by drag and drop, and a page dragged from a tree
  onto the section is starred. Pages in the trash or no longer shared with the user are hidden from the list.
- Cover images: a banner at the top of a page or database, from an uploaded image, an image link or one of six
  built-in gradients. Images are repositioned by dragging them up or down. Covers show on public links, and the
  Notion import brings them in (Notion's own files are copied, links are kept).
- Toggle blocks and toggle headings ("/" menu): each reader opens and closes them without changing the page for
  others. Columns: blocks side by side in 2 or 3 columns, one under the other on phones; Backspace in an empty
  column removes it. The Notion import keeps toggles and columns, and the Markdown export writes toggles as
  `<details>`.
- The "/" menu also finds commands by their name in the interface language.
- New database views: list (one line per row), gallery (cards topped by the row's cover or the first image of its
  page) and calendar (month or week, rows placed on a date column, dragged to another day to change their date,
  date ranges shown on every day, "+" on a day to add a row on that date).
- Timeline view: rows as bars from their start date to their end date, by days, weeks or months. Bars are dragged
  to move them and by their ends to change the start or the end (on phones too); a row without a date gets one by
  clicking on its line.
- Calendar block ("/" menu): the dated rows of one or several databases on one month or week calendar, each
  database in its colour and with its date column. Rows are dragged to another day, "+" adds a row in the chosen
  database, and readers only see the databases they can open. "Subscribe" gives each user a private, read-only
  iCal link (renewable, can be turned off) for phone and desktop calendars. Public links show the databases they
  publish.
- Personal home page, opened at sign-in and from "Home" in the sidebar: a greeting, then widgets each user
  arranges like blocks of a page ("/" to add one, drag to reorder): recently visited pages (cards with their
  cover), favorites, upcoming events of chosen databases (next 7 to 90 days), and the first rows of a database view
  (a checkbox column can be ticked from there). It is an ordinary page underneath, so any other block works too.
- Templates. Row templates ("Templates" in a database's toolbar): content and values that new rows start with, edited
  like a row, one of them used for every new row if chosen. Page templates ("Use as a template" in a page's menu):
  an empty page offers them, and the copy brings the template's content, icon, cover, subpages and databases (with
  their columns, views and rows), and attached files.
- Page history (clock button in a page's header): versions are kept as the page is edited (every 10 minutes at
  most while people type, and when the last of them leaves), with who edited. Each version shows what changed
  (added lines in green, removed ones struck in red) or the page as it was, and can be restored; the current
  content stays in the history. All versions of the last day are kept, then one a day for a month, then one a week.
- Backlinks: "Linked from" at the bottom of a page lists the pages that link to it or mention it (with the
  sentence around the link), among those the reader can open.
- Search inside attached files: the text of PDFs, of images and scanned PDFs (OCR, French and English) and of text
  files is read in the background when they arrive, existing files included. Search finds them by their words or
  their name; the result opens the page holding the file, with a link to the file itself. The Docker image now
  includes poppler and tesseract (`OCR_LANGS` sets the OCR languages).
- Dates in plain words: typing "@" followed by a date in French or in English inserts it in the text, whatever the
  interface language: `@demain 9h`, `@tomorrow at 2pm`, `@vendredi`, `@next monday`, `@dans 3 jours`, `@in 2 weeks`,
  `@15 novembre`, `@nov 15`, `@15/11` (`11/15` in English), `@2026-11-15`… A date shows as "Tomorrow at 9:00 AM" and
  opens to change its day, its time and its reminder. The Notion import brings Notion's dates in, search finds pages
  by their dates (`2026-11-15`), and the Markdown export writes them as such.
- Reminders: a date can remind the person who set it (`@rappel demain 9h`, `@remind friday`, or from the date itself),
  at the time or some minutes, hours or days before (9:00 for a day without a time). "Reminders" in the sidebar lists
  them, with the number of those due; each is marked as done from there. The app shows a notification when one falls
  due, and devices where "Get notifications on this device" is turned on receive it even with the app closed (Web
  Push; needs HTTPS, and on iPhone the app added to the home screen).
- REST API with personal tokens ("My account › API tokens"): each token is limited to some spaces, read-only or
  read and write, and can expire; it is shown once, and the list shows when each was last used. With a token,
  scripts and apps read and write pages (content as Markdown or as the editor's JSON, changes shown live to people
  editing), query databases (filters, sorts, pages of results; columns and options named by their names), add and
  change rows, upload files and search. Tokens can't touch the account, sharing, public links or the
  administration. Documented in [docs/API.md](docs/API.md).

### Fixed

- French interface: a few labels were not translated (column menu, filters, code button, plugins page, one
  server error), and wording is now consistent ("base" rather than "database", "agrégation" rather than "rollup").
- The "Write, or type /" hint stayed on empty lines after the cursor had left them.

## [1.1.0] - 2026-10-29

### Mobile

- Installable app (PWA): manifest, icons, service worker that keeps the app's shell available.
- Phone layout: the sidebar opens as a drawer, page headers stay at the top, smaller margins.
- Editing toolbar above the keyboard on touch screens: "/" menu, bold, italic, link, heading, lists,
  indent and outdent, move a block up or down, undo and redo.
- Database tables show as cards on phones; a new row opens at once to fill it in.
- Menus fit the screen and the space left by the keyboard.

### Offline

- Pages already opened on a device open and can be edited without network; their content is kept in the browser
  and merged with others' changes when the connection comes back.
- Database cells, page titles and icons changed offline are queued and sent in order once back online.
- Badge showing the offline state, the changes waiting and those the server refused.
- Signing out removes the offline copy of the account from the device.

### Account and data

- "Import" section in "My account", presenting the ways to bring data in (Notion, CSV / JSON, backup).
- "Empty a space": deletes every page and database of a space one owns, trash included.
- "Delete my account": deletes the account, its personal space and the shared spaces only it is in.
  Refused while the account is the last administrator or the only owner of a space others use.

### Import from Notion

- "Import from Notion" in "My account" › "Import": imports the pages and databases shared with a Notion integration into a space.
- Page tree, emoji icons, text with its formatting, lists, to-dos, quotes, callouts, code, tables, images and files
  (copied to Nootion), mentions and links between pages.
- Databases with their columns (select options, number formats, people matched by email), rows and their content,
  two-way relations, rollups and formulas translated to Nootion's formula language.
- Formulas Nootion can't compute keep their values in a text column; a report lists them along with what was
  imported differently (toggles shown open, columns put one under the other…).
- Importing again brings in what changed in Notion without creating duplicates. The integration secret is stored encrypted.

### Fixes and documentation

- Database tables show one line above the column headers instead of two.
- File sizes are shown in the interface's language.
- The deployment guide is no longer specific to TrueNAS: it describes running with Docker Compose on any host.

## [1.0.0] - 2026-10-29

First public version.

### Accounts and sharing

- Administrator account created at first launch, invitation links, admin / member roles.
- Private personal space for each user and shared spaces (owner, editor, commenter, viewer).
- Pages private by default, sharing a page with a user, revocable read-only public link.
- English and French interface, chosen when creating the account and changeable in "My account".

### Pages

- Notion-like editor with "/" commands, real-time collaborative editing, attached files, links between pages.
- Page tree with drag and drop, icons, trash with restore.
- Full-text search in titles and content (Ctrl+K or ⌘K), accent-insensitive.

### Databases

- Typed columns (text, number, amount, percent, date, selects, checkbox, link, email, person,
  files, automatic dates and author).
- Calculations under columns, one-way or two-way relations, rollups.
- Notion-like formulas with live checking.
- Table and board views, each with its own filters, sorts, groups and columns.

### Plugins

- SDK to add blocks, API routes, scheduled tasks and formula functions, with translatable manifests.
- "Embeds" plugin included (`/embed`: YouTube, Vimeo, Spotify, Google Maps, Figma, link previews).

### Data

- Markdown (.zip), CSV and JSON export, CSV import, full backup download.
- Single Docker image (amd64 and arm64), data in `/data`, migrations applied at startup.

[5.0.1]: ../../releases/tag/v5.0.1
[5.0.0]: ../../releases/tag/v5.0.0
[4.4.0]: ../../releases/tag/v4.4.0
[4.3.1]: ../../releases/tag/v4.3.1
[4.3.0]: ../../releases/tag/v4.3.0
[4.2.0]: ../../releases/tag/v4.2.0
[4.1.0]: ../../releases/tag/v4.1.0
[4.0.0]: ../../releases/tag/v4.0.0
[3.6.0]: ../../releases/tag/v3.6.0
[3.5.0]: ../../releases/tag/v3.5.0
[3.4.0]: ../../releases/tag/v3.4.0
[3.3.0]: ../../releases/tag/v3.3.0
[3.2.1]: ../../releases/tag/v3.2.1
[3.2.0]: ../../releases/tag/v3.2.0
[3.1.0]: ../../releases/tag/v3.1.0
[3.0.0]: ../../releases/tag/v3.0.0
[2.0.1]: ../../releases/tag/v2.0.1
[2.0.0]: ../../releases/tag/v2.0.0
[1.2.0]: ../../releases/tag/v1.2.0
[1.1.0]: ../../releases/tag/v1.1.0
[1.0.0]: ../../releases/tag/v1.0.0
