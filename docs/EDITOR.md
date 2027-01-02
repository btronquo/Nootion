# Writing, finding and printing

This page explains, for everyday users, the editor and search features that are not obvious at first sight:
naming a new page, selecting several blocks, text colours, code blocks, equations, the list of all your to-dos, reading and annotating PDFs, locking a page or a database, the command palette,
search filters and saved searches, and printing a page or saving it as PDF. Importing Markdown, HTML, Word or CSV
files is described in
[DEPLOYMENT.md](DEPLOYMENT.md#importing-from-files).

## Naming a page as soon as it's created

A new page opens right away with the cursor in its title, ready to be named: just type. When the title already has a
text (a page made from the template gallery, a row from a row template), that text is selected, so typing replaces
it. This works for every way of making a page: the **+** of a space or of a page in the sidebar, *New page* in the
command palette, *Add a subpage*, the template gallery, and a new row of a database opened in the side panel or as a
page. The **/page** command opens the subpage it makes too, after adding its link where you typed.

It is a personal setting, on by default: **My account › Appearance › Name a page as soon as it's created**, also
offered on the "Pages made of blocks" step of the guided tour. Turned off, "/page" only adds the link and stays on the
page.

![A page made from a template, its title selected](screenshots/name-new-pages.png)

## Selecting several blocks

Several blocks can be selected at once, to copy, cut, delete, duplicate or move them together. Selected blocks are
shown on a light blue background.

- **Draw a rectangle**: press in the margin of the page (left or right of the text, or below it) and drag over the
  blocks. Inside a list, the rectangle selects the items it touches.
- **Escape**: while typing, selects the block the cursor is in. **Shift+↑** and **Shift+↓** then add the block above
  or below (or take it back off). **Escape** again unselects them.
- **Shift+click**: with blocks selected, a click with Shift held on another block (or on its handle ⋮⋮) selects
  everything in between.
- **Ctrl+A** (⌘A): a first press selects the text of the block, a second one every block of the page.
- **Highlighted text**: with text highlighted across several blocks, a click on the handle (⋮⋮) of one of them selects
  all of those blocks and opens their menu.

With blocks selected:

| Action | Keys |
| --- | --- |
| Copy, cut, paste over them | Ctrl+C, Ctrl+X, Ctrl+V |
| Delete | Delete or Backspace |
| Duplicate | Ctrl+D |
| Move up or down | Ctrl+Shift+↑ / ↓ |
| Select the block above or below instead | ↑ / ↓ |
| Go back to typing, at the end of the last one | Enter |

Typing a letter does not replace the selected blocks. To move them elsewhere on the page, drag the handle (⋮⋮) of any
of them: they all follow. A click on that handle opens a menu for all of them: turn into, colour, copy, cut,
duplicate, move up or down, delete. On Mac, use ⌘ instead of Ctrl.

**Turn into** changes every selected block at once, in one step that Ctrl+Z undoes: into text, a heading (1 to 4), a
list, a quote, a callout or code. Made into a list, they become the items of one list. Each block keeps its colour,
and links to it keep working. Blocks that aren't text (an image, a divider) are left as they are, and the blocks stay
selected for the next action.

![Three blocks selected, their menu open on Turn into, with the four heading levels](screenshots/turn-into-several.png)

### Moving blocks to another page

*Move to…* in the menu of a block's handle (⋮⋮), or of the selected blocks, opens a search of the pages of the space
(a list at the top chooses another space): a click on one, or Enter for the first found, sends the blocks to the end of
that page. They keep their identity: a link to one of them (*Copy link*), shared before or after, leads to its new page
and shows it for a moment. Comments on their text go with them, replies and resolved ones included: they are then
seen by the people who can read that page.

A bar at the bottom of the page says where they went, with *Undo*: it brings them back where they were, as they are now
in the other page, with their comments. Undo (Ctrl+Z, ⌘Z) does the same until you edit the page again.

![Move to a page: a search of the space's pages, with the chosen block highlighted behind](screenshots/block-move-to.png)

Drag one block, or the selected blocks, by their handle onto a link to another page (a subpage's entry, for one): the
link lights up, and on drop the blocks go to the end of that page (before its empty last line) and leave this one,
without leaving it. They stay faded until that page has them; if it can't take them (no right to edit it, locked, a
database), they stay where they were and a message says why. Items of a list arrive in a list like theirs. Undo
(Ctrl+Z) brings them back here, and leaves the copy in the other page.

## Blocks under a block of text

Any block can go under the block of text above it, to write notes as an outline where what belongs to what shows at a
glance. Press **Tab** in a block to put it under the one above it, and **Shift+Tab** to take it back out. The children
are drawn indented under their parent, which looks like ordinary text: no bullet, no box.

- A parent takes its children along: drag its handle (⋮⋮), move it with Ctrl+Shift+↑ / ↓, copy, cut, duplicate or delete
  it, and they all go with it. Its menu turns the parent itself into another kind of block, or colours it.
- Children can be anything: text, headings, code, images, files, toggles, other parents. Turning a child into another
  kind of block, or typing ```` ``` ```` to make it code, keeps it where it is.
- Children can have children of their own. Tab works on several selected blocks at once.
- A parent folds: the arrow left of its first line (shown when the mouse is over it, always once folded) hides its
  children, and **Ctrl+Enter** (⌘Enter) in its first line does the same. As with toggles, folding is yours alone: the
  page doesn't change for the others. This device remembers it. Going into a hidden child (a link to it, Tab under a
  folded parent) unfolds the parent. A page prints as it is shown.
- Shift+Tab puts a child right after its parent; the children that were below it go under it, so nothing changes place
  on the page.
- Backspace at the start of a parent joins its text to the line above, and its children go under that line. Enter at the
  start of a parent adds a line above it.
- In lists and tables, Tab keeps its own meaning (indent an item, next cell). On a phone, the indent buttons of the bar
  above the keyboard do the same.
- In Markdown (export), the children follow their parent, as Markdown has no indented paragraphs. Pages imported from
  other tools keep the blocks that were indented under a block of text under it.

![Notes in outline: children under a heading and under a paragraph, code among them](screenshots/nested-blocks.png)

![The same notes, one parent folded](screenshots/nested-blocks-fold.png)

## Links

Links are written in the colour of the text around them, with a soft line under the letters that darkens on hover, so
that they suit every colour theme. A link to a page shows the page's icon centred on the line, and only its title is
underlined.

Rest the mouse on a link to see where it leads: the address of a web link, or the page (its icon, its title and the
pages above it) of a link to a page. The card has a button to copy the address and, on a page you can edit, *Edit* to
change the address of a text link (an empty address removes the link and keeps the text).

*Copy link* in the menu of a block's handle copies a link to that block: opened, the page scrolls to it and shows it
for a moment. The link follows the block when it moves to another page (*Move to…*, or dropped on a link to a page).
The link still works when the page it was made in is in the trash, deleted for good, or closed to you, as long as the
block is now in a page you can read. A block deleted, or in a page you can't read, shows *This block can't be found*
at the top of the page, without saying which. Duplicating a page, or making one from a template, gives the copy's blocks links of their own; links
inside the copy lead to the copy.

### References to blocks

Paste a link to a block (*Copy link* in its menu) on its own, with no text selected, and it becomes a **reference**: a
short pill with the start of the block's text, kept up to date when the block changes (the page reads all its references again, in one go, every half
minute, and when you come back to the tab). Rest the mouse on it to see its page; a click opens that page and shows
the block, even if it moved to another page since. With text selected, the pasted link goes on the text, as any link.
*Copy reference*, in the same menu, always pastes a reference, even over selected text (elsewhere, it pastes the link).

Or type `((` and words of a block's text (or */Block reference*): the blocks that have them, in the pages you can read,
are listed with their page, those of this page first. Pick one to put a reference to it there.

![Typing (( and words lists the blocks that have them](screenshots/block-reference-search.png)

A block cited elsewhere shows a small count after its text (↩ 2), one for each citation: a click lists them, with
their page and the line around, and a click on one opens that page on the line that cites it. Text links to the block
count too, and so do citations in a synced block: the page opens on the line, inside the synced block. Nothing shows
on the other blocks.

A reference shows the block only to people who can read the page it is in: anyone else, and a block deleted, sees
*Block not found*. Public pages show *Referenced block* without its text, and Markdown exports a link to the block.
A reference is not a synced block: it shows the block, it doesn't edit it.

![A page citing two blocks of another page, and one deleted since](screenshots/block-reference.png)

![The count after a cited block, and each citation with its page and line](screenshots/block-backlinks.png)

## Text colour and highlight

Select some text: the selection toolbar has an **A** button. It opens the nine colours that blocks already have,
twice: once for the **text** itself, once for a **highlight** behind it. *Default* and *No highlight* take them off.

- **Ctrl+Shift+H** (⌘⇧H on a Mac) highlights the selection in yellow, or removes the highlight.
- On a phone, the editing bar above the keyboard has the same **A** button.
- Colours show on public pages, in the page history and through the API.
- In Markdown (export, import, API), a highlight is written between `==`: `==important==`.

## Code blocks

Type ` ``` ` or choose *Code* in the "/" menu. The menu above the block picks the language of the code:

- **Auto** (the default) guesses the language as you type, and shows what it found ("Auto · Python").
- Type in the menu to find one of about 35 languages; **Plain text** turns colours off.
- **Copy** copies the whole block; **Wrap lines** shows long lines on several lines instead of scrolling sideways.
- A long block without wrapping shows its sideways scrollbar while the mouse is over the code, and selecting text past
  its left or right edge scrolls it.
- **Tab** indents inside a code block.

Each language is downloaded the first time a block uses it, so pages without code load nothing more. Public pages
show the colours too. Code blocks imported from Markdown (` ```python `) or from other tools keep their language.

## Equations

Equations are written in LaTeX and drawn as they would be on paper.

- **A block equation**, centred on its own line: type `$$` then a space at the start of an empty line, or choose
  *Equation* in the "/" menu. Its editor opens at once.
- **An equation in a line of text**: type it between dollars, `$\pi r^2$`; the closing `$` turns it into an
  equation. *Inline equation* in the "/" menu does the same. Prices are left alone: in "between $5 and $10" nothing
  changes, because an equation may not start or end with a space and a `$` followed by a digit does not close one.
  Type `\$` for a dollar that should never start an equation.
- **Click an equation** (or select it and press Enter) to change it: a small editor shows the LaTeX and the drawing
  as you type. A mistake is explained under it ("Expected '}'…") and the equation shows its LaTeX in red until it is
  fixed. Enter closes the editor of an inline equation; a block takes several lines and closes with Ctrl+Enter (⌘↩)
  or *Done*. An equation left empty is removed.

The drawing library is downloaded the first time a page shows an equation, so pages without one load nothing more.
Equations show on public pages, in the history, in print and in the dark theme. Search finds a page by the LaTeX of
its equations. For safety, commands that would make links or add HTML (`\href`, `\url`, `\includegraphics`…)
are not drawn.

In Markdown (export, import, API), an inline equation is written `$…$` and a block between two `$$` lines;
` ```math ` blocks are read as equations too. Equations from other tools' exports (HTML pages drawn with KaTeX, the
API import) are kept as equations.

## Tasks: all your to-dos in one list

**Tasks**, in the sidebar under *Notifications*, lists every to-do still unchecked in the pages you can read, in all
your spaces and in the pages shared with you. To-dos are the checkboxes of the editor (type `[]` or choose *To-do
list* in the "/" menu); database rows keep their own filtered views.

Only the **planned** to-dos are listed at first: the ones with a date, a repeat or your `@name` (or one of your
groups'). The other checkboxes of your pages (a recipe's ingredients, a packing list, a checklist imported from
other tools) stay out of the way; a line says how many are left out. Tick **Every checkbox**, at the right of the
filters, to list them all: the choice is remembered on this device, for the list and for the home widget.

- **By page** (the default) shows the to-dos page by page, the pages changed last first, in the order of each page.
- **By date** sorts them by the first date written in their line (`@friday`, `@2026-12-01`): *Overdue* (in red),
  *Today*, *Next 7 days*, *Later* and *No date*. Each to-do then says which page it is in.
- Filters: a **space**, **Mentioning me** (to-dos with your `@name`) and **With a date**.
- **Check a box** in the list and it is checked in its page, for everyone who has it open, and kept in the page's
  history. A repeating to-do behaves as in its page: it unchecks by itself on its next day, with its date moved.
- **Click the text** to open the page at that to-do: the page scrolls to it and shows it for a moment.
- **Done lately**, at the bottom, lists what was checked in the last 7 days, here or in the pages: uncheck one to put
  it back on the list.

You can only check the to-dos of pages you may edit; the others show a box you can't click. To-dos of templates and
of pages in the trash are not listed. The home page has a **Tasks** widget with the first to-dos (the dated ones
first) and a link to the whole list; add it to any page with *Tasks* in the "/" menu.

## Daily notes

![Today's note, with "Previous note", "Choose a day" and the Journal page in the sidebar](screenshots/daily-notes.png)

Daily notes are **off until you turn them on**, so that nobody gets a sidebar entry they don't use: tick *Show daily
notes* in *My account › Appearance*, choose *Show daily notes* in the command palette, or turn them on from their card
in the guided tour. Turned off again, the entry and the shortcut go away; the notes already written stay where they
are.

Once on, **Today's note**, in the sidebar under *Quick capture*, opens the page of the day: *Friday, December 11, 2026*. It is
made the first time it is opened, under a **Journal** page at the top of your personal space, and opened again the
rest of the day. Ctrl+Alt+J (⌃⌥J on a Mac) and *Open today's note* in the command palette do the same.

- **Write anything**: it is an ordinary page, with its blocks, to-dos, dates and databases. Its title can be changed:
  the note stays the note of its day.
- **Previous note / Next note**, above the title, go to the nearest days that have a note, skipping the empty ones.
- **Choose a day** opens a calendar of the month, the days with a note marked with a dot. A click opens the note of
  that day, made if needed: a note for yesterday, or one prepared for a meeting next week. *Today* comes back to
  today's note.
- **A template**: at the bottom of the calendar, *New notes start from* picks one of your page templates (mark a page
  as a template in its menu). Each new note is then a copy of it, its icon and cover included. Notes already written
  don't change.
- Newer notes sit higher in the sidebar, under *Journal*, and the journal page links to each of them.

"Today" is the day on your device, wherever you are. Each person has their own journal; a note can be shared or moved
like any page, and a note in the trash is no longer the note of its day (opening that day makes a new one). Guests
have no journal.

## Template gallery

![The template gallery: seven ready-made templates, by kind, with a search box](screenshots/template-gallery.png)

A page can start from a template: on an empty page, *Start from a template* offers the template pages of your spaces
and **More templates…**, which opens the gallery. *Template gallery* in the command palette (Ctrl+K) opens it too, to
make a new page at the top of a space (*Create in* chooses which one).

The gallery shows three kinds of templates, filtered on the left and found by the search box:

- **Ready-made**, written in your language: *Project tracking* (tasks on a board, a timeline, a checklist in each new
  task), *CRM* (contacts and deals through the stages of a sale, with amounts and follow-up dates), *Meeting notes*
  (one page per meeting, with an agenda, decisions and action items), *Wiki* (a home page, a guide for newcomers, a
  glossary and articles by category), *Journal* (an entry per day, with a mood and a few prompts), *Reading list*
  (books, articles and podcasts on a shelf, with ratings and notes) and *Budget* (income and expenses by category, with
  totals and charts). Each one comes with a few example rows, to see how it works and delete afterwards.
- **This server**: the templates administrators shared with everyone, whatever spaces they are in.
- **Your spaces**: the template pages you can read (mark a page as a template in its menu).

A click on a template shows what it holds (its subpages and databases, with their number of rows); *Use this template*
fills the empty page (its title is kept) or makes the new page, with every subpage, database, view, row template and
file. Using a template again makes a new copy: pages already made from it don't change.

### Template files

A template travels as a small `.nootion-template.json` file, like colour themes:

- **Export**: *Export to a file* in the banner of a template page, or *Download the file* in the gallery for any
  template. The file holds the page, its subpages, its databases (columns, views, rows, row templates) and its
  attached files (20 MB at most). People in cells, relations to databases outside the template and the fonts added
  on the server are left out, since they mean nothing elsewhere.
- **Import**: *Import a file* in the gallery makes a template page at the top of the chosen space, offered from then on
  like any template page of that space.

### Sharing a template with the whole server

Administrators see **Share with the whole server** in the banner of a template page: everyone then finds a copy of it
in the gallery, under *This server*, even without access to the page. Sharing it again (*Update the shared copy*)
replaces the copy with the page as it is now.

*Administration › Templates* lists these templates (renamed, given a description, downloaded or removed there), imports
template files for the whole server, and turns off the ready-made templates or the gallery itself. With the gallery
off, empty pages offer only the template pages of the spaces, as before.

## Page covers from photo libraries

*Add a cover* (or *Change cover*) opens the gallery (gradients, an upload, a link) and one tab per photo library the
server offers. Type a few words, press Enter, and click a photo: it becomes the cover, with its photographer credited
at the bottom ("Photo: Jane Doe · CC BY 2.0 · Openverse"), as each library requires.

- **Openverse** (photos under free licences) works without any setting. Photos whose licence forbids commercial use
  are left out, unless an administrator allows them.
- **Unsplash** and **Pexels** appear once an administrator saves a key of their own in *Administration › Cover
  images* (free keys, created on unsplash.com/developers and pexels.com/api). Searches go through the server: the
  keys never reach browsers.
- Photos from Openverse and Pexels, and pasted links, are **copied into the page's files**: the cover shows without a
  connection (desktop app, offline mode). Unsplash photos stay links, because Unsplash's API rules ask to show them
  from its servers: they need a connection.
- When a cover is removed or replaced, its file is deleted unless the page's content, its history or another page
  still shows it.

![The cover picker searching Openverse](screenshots/cover-search.png)

## Fonts of pages

The **⋯** menu of a page starts with its font: tiles showing "Ag" in each one. **Default** follows the server's font;
**Sans**, **Serif** and **Mono** are built in, and the fonts added by administrators come after them. The choice is the
page's own: everyone sees it, on public links too, and the desktop app keeps it. Code blocks keep their monospaced
font. A database page keeps the interface's font.

Administrators set the default font of every page, and add fonts, in *Administration › Fonts*:

- **Import a font file**: WOFF2, WOFF, TTF or OTF, up to 5 MB. It is named after its file (rename it in the list).
  One file per font: a variable font holds every weight, otherwise bold is drawn by the browser. Check that the
  font's licence allows its use on a website. The files are kept in the data folder (`fonts/`) and in backups.
- **A font installed on the computers** (Calibri, Aptos…): only its name. Readers who don't have it see Sans.

When a font is removed, the pages that used it, and the server's default if it was this one, go back to the
default font.

![Choosing the font of a page](screenshots/page-fonts.png)

## Colour themes

![Editing a theme: its name, the theme it starts from, a light or dark base, and three colours](screenshots/color-themes.png)

Besides Light, Dark and System, everyone can make **colour themes** of their own in **My account › Themes**:

- **New theme** starts from one of six ready-made themes (Sepia, Mint, Lavender, Midnight, Forest, Plum) or from the
  default colours. A theme is three colours, a **background**, a **text** colour and an **accent**, on a **light or
  dark base** (shadows and the browser's own controls, such as scrollbars and date pickers, follow the base). Borders,
  hovers, grey text and the shades of the accent all come from these three colours.
- The whole page shows the theme while it is being changed; *Cancel* puts the previous one back.
- Themes are saved on the account, so they are there on every device; the theme **in use** is chosen on each device,
  and applies at once on the next visit. Choosing Light, Dark or System again (in My account
  or in the command palette) goes back to the default colours.
- **Export to a file** saves a theme as a small `.nootion-theme.json` file; **Import a theme** reads one (or several),
  to share themes with other people or other servers.

Printing stays on white paper, whatever the theme. *My account* has a menu on the left (a row of tabs on phones) to go
straight to each of its sections, as in Administration.

## Restoring one block from the history

![The history of a page: a deleted block struck through in red, with "Go back to this text" on a changed one](screenshots/block-restore.png)

The history (the clock at the top of a page) shows what changed in each version: added blocks in green, removed or
changed ones struck through in red. Pointing at a red block shows a button that puts that block alone back into the
page, without going back on the rest of it:

- **Restore this block**, for a deleted paragraph, heading, list item, image…: it goes back next to the nearest block
  around it that is still in the page (a list item goes back into its list).
- **Go back to this text**, for a block that was changed: the older wording takes the place of the new one, when the
  new one is still in the page (it keeps its anchor, so links to it still work).

Nothing is lost: the page as it was before is kept as a version, and a block already back in the page isn't added
twice. It needs edit rights, and an unlocked page. The button can be turned off in **My account › Appearance**
("Restore this block" in the history); restoring a whole version stays available either way.

## Reading and annotating PDFs

A PDF attached to a page shows its pages right there, one at a time, with arrows to turn them. Clicking it opens
it on the whole screen, to scroll through all its pages and zoom in or out. On a phone or a tablet, two fingers
zoom the pages (50 % to 300 %) around the spot you pinch, and the − and + buttons stay on the screen.

Images open on the whole screen too, from a click (or a tap; on a page you can edit, a first tap selects the image and
a second one opens it), on locked pages as well. On a touch screen, two fingers zoom the image, one finger moves it
once zoomed, a double tap zooms on that spot or back out, a swipe left or right goes to the next or previous image,
and a swipe down closes the viewer.

A link to an attached file (`/api/attachments/…`), pasted or written in Markdown, opens like the file's block: a PDF in
this viewer, an image in the image viewer, other files are downloaded.

![A PDF open on the whole screen: highlighted lines in yellow and green, and the list of highlights with a comment](screenshots/pdf-viewer.png)

In the full-screen view, select words to:

- **highlight** them in yellow, green, blue or pink;
- **comment** on them: the comment starts a thread in the page's comments, like a comment on a passage of text, with
  the name of the file and its page; mentions and replies work the same way;
- **quote** them in another page: the words are added at its end in a quote, with a link (“file.pdf, p. 3”) that
  opens the file on that passage.

The highlights are listed beside the file, by page, with their comments. Clicking one goes to it; its menu changes
its colour, copies it as a quote to paste anywhere, or deletes it. Everyone who can read the page sees the
highlights; highlighting takes the right to comment, and a highlight is changed or deleted by its author or by an
editor of the page. The editors of a page can hide the pages of a PDF (the eye at its top right), leaving its name
and size. Showing the pages can be turned off for yourself in **My account › Appearance**. Public pages and
mini-sites keep a link to download the file.

A PDF keeps the name its file had on the computer it came from. The editors of the page rename it with the pencil
next to its name, in the block or in the full-screen view: **Enter** saves, **Escape** cancels, and a name that is
empty or only spaces is refused. The extension (.pdf) stays, added back when left out. The new name is the one the
file downloads under, and the title of the blocks that show it, in every page you can edit (a block whose title was
changed by hand keeps it). Links to the file keep working: it is the same file.

Deleting a block leaves its file on the server, so that undoing brings it back. To remove the file itself, choose
**Delete file** in the menu of an image, video, audio, PDF or file block (the dots on its left), or the crossed-out file next
to a file in a database cell, and confirm: the file is deleted along with the block, or taken out of the cell. It is
refused while another page, a page in the trash, a cover or a template still shows the file, and the message names
the pages you can see. Older versions of the page then show the file missing. Files that nothing has shown for 7 days
(blocks deleted, cells emptied, images dropped before they were placed) are deleted on their own, unless an older
version of a page still shows them.

## Audio block

`/audio` adds an audio block: **Upload an audio file** (or a cloud drive's button, Nextcloud…) puts a sound in it, and
it plays in the page: play/pause, seek, time and volume from the browser's player, the **1×** button for the speed
(1.25×, 1.5×, 1.75×, 2×, 0.75×, then back to 1×), and a button to download the file. A sound dropped, pasted or uploaded
in a page lands in an audio block, as an image or a video does; sounds already in a file block play there too.

Formats: MP3, M4A (AAC), WAV, OGG, Opus, AAC and FLAC, whatever name the browser gives them (`audio/x-m4a`,
`audio/x-wav`…). A sound sent without a type is recognized by the end of its name. They are served inline, by parts
(Range), so that a long recording starts at once and can be played from any point. Imports turn audio blocks of
other tools, `<audio>` tags and sounds linked alone on their line (Markdown) into audio blocks; the Markdown export
writes them back as a link to the file (`[🎧 name](file)`). **Delete file** in the block's menu deletes the sound with
it.

## Locking a page or a database

A reference page (a procedure, a contract, a checklist used by everyone) can be changed by accident. Lock it: in the
page's **⋯** menu, turn on **Lock page** (or *Lock database*), or type "lock" in the command palette.

- A locked page shows a **Locked** padlock at the top. Its content, title, icon and cover are read-only for
  everyone, you included, until someone unlocks it.
- Anyone who can edit the page can unlock it: click the padlock, or turn the switch off in the menu. The lock
  prevents mistakes; it is not a permission (sharing decides who can edit).
- A **locked database** keeps its columns, views (filters, sorts, groups, widths) and row templates as they are,
  and shows the padlock beside its view tabs, also where it is shown inside another page. Its rows can still be
  added, filled in and deleted; only existing options can be picked in a select column.
- A row opened as a page can be locked on its own: its cells and content are then read-only.
- Comments, favourites, sharing, moving and exporting still work on a locked page. Its to-dos show in **Tasks** but
  can't be checked from there. A version from the history is restored once the page is unlocked.
- People who have the page open see it switch to read-only (or back) at once.

The server refuses the changes too, not only the interface: the API answers `423 Locked`, and the live editor opens
the page read-only. The lock travels with the desktop app's sync like the page's other settings.

## Linked views: a database shown in another page

A **linked view** shows a database that lives elsewhere, inside any page, with filters, sorts and views of its own.
Typical use: one "Tasks" database, and in each project page a view of it showing only that project's tasks.

- Type **/linked view** (or *Linked view* in the "/" menu), then pick the database in the list that appears.
- The view starts as a copy of the database's first view. Filter, sort, group, hide columns or add views (board,
  calendar, timeline…) as usual: it changes only this block, never the database's own views or other linked views.
- Rows are the database's: adding, editing or deleting a row here does it in the database, for everyone.
- The title (with a link icon) is the database's and opens it. Renaming happens in the database itself.
- Who sees what doesn't change: someone who can't read the database sees a notice instead. The editors of the page
  may change the linked view's views even if they can only read the database; its rows stay read-only for them.
- Deleting the block removes its views after 30 days, so that undo or the page's history bring it back intact.
  Duplicating the page, or making pages from a template, copies the linked view with its filters.
- A linked view's views belong to its page: locking the database doesn't freeze them, locking the page does.

## Synced blocks: the same content in several pages

A **synced block** shows the same blocks in several pages: a notice, a checklist, a list of contacts written once and
kept up to date everywhere. Editing it in any page changes it in all of them, live.

- In a block's menu (the dots left of it), **Turn into synced block** (*Synchroniser ce bloc* in French) turns that block into a
  synced block in place. A list item takes its whole list with it.
- **Copy synced block**, in the block's menu or in the bar that appears when the mouse is over it, copies it: paste
  it in another page and both copies show the same content. Copying it with the keyboard (select it with its dots,
  then Ctrl+C) works too.
- **/synced** (or *Synced block* in the "/" menu) makes a new, empty synced block, or shows one already used
  elsewhere: the list shows the start of each one and the page it comes from, and can be searched.
- A synced block has a thin orange frame when the mouse is over it, and its bar says **Synced in 3 pages**: a click
  lists those pages, the one it lives in marked "original".
- Removing a copy leaves the others as they are. **Unsync** turns one copy into ordinary blocks, with the content it
  had; the other copies stay synced.
- Its content lives in the page where it was made: someone who can read the page showing it but not that page sees
  "No access to this content" instead. Moving that page to the trash does the same for the copies elsewhere, until
  it is restored.
- Inside a synced block, the "/" menu has everything except new subpages, databases and synced blocks.
- Search finds the words of a synced block and leads to the page where it lives; a link inside it counts as a link
  from that page. Exports, public pages and the Markdown of the API write its content in each page that shows it
  (a public page only shows it if whoever made the link can read it). Duplicating a page, or making one from a
  template, copies the synced blocks made in it as new ones. Synced blocks work offline and with the desktop app like
  any page.
- The import from other tools keeps synced blocks synced: the original and its copies become one synced block. A copy
  whose original was left out of the import becomes the original.

## Page graph

The **Graph** page (in the sidebar, or from the command palette) shows the pages of your spaces as dots, with a line
for each link or mention between them and a dotted line from a page to its subpages. Hover a dot to see its links,
click it to open the page, scroll to zoom and drag to move. Three boxes above it choose what it shows:

- **Subpages**: the dotted lines between a page and its subpages.
- **Pages without links**: the pages that nothing links to and that link to nothing.
- **Database rows** (off by default): the rows of your databases, as orange dots. Each row is tied to its database by
  a dotted line, which stays when subpages are hidden; the subpages of a row hang from it, mentions of a row link to
  it, and a relation cell links the two rows it joins.

![The local graph of a page: only the pages up to two links away, the page circled in blue](screenshots/graph-local.png)

Under them, filters narrow it down (they are kept in the page's address, so a filtered graph can be bookmarked):

- **Space**: only the pages of one space.
- **Tag**: an option of a select or multi-select column of one of your databases (*Reading › Theme: Science*). Only
  the rows with that tag remain, with the pages they link to or that mention them; the database itself is left out,
  so that its other rows don't come along. Choosing a tag shows the rows.
- **Local graph**: right-click a dot (long press on a phone), or choose *Local graph* in the "…" menu of a page, in
  its menu in the sidebar or in the command palette, to see only the pages around it, 1, 2 or 3 links away. The page
  is circled in blue; the cross goes back to the whole graph.

*Local graph* in the menus can be turned off in My account › Appearance, or from the command palette.

The graph only shows the pages and rows you can open. The [API](API.md) gives the same graph with
`GET /api/pages/graph` (`?rows=1` for the rows, each with its `tags`).

## Command palette (Ctrl+K)

**Ctrl+K** (⌘K on a Mac), or *Search* in the sidebar, opens one box for both finding pages and doing things.

- With nothing typed, it lists the actions you used last, then your **saved searches**.
- Typing finds pages (see below) and, above them, the **actions** whose name matches: new page or database (in the
  open page's space or another one), quick capture, add a subpage, go to Home, Notifications, Tasks, All pages, Graph,
  Trash, My account or Administration, change the theme or the language, and the open page's own actions (share,
  favorite, comments, history, full width, duplicate, move to, copy link, export, print).
- Start with **>** to list actions only.
- **↑ ↓** choose, **Enter** opens the page or runs the action, **Esc** closes.

Matching ignores accents and case, and the actions used most recently come first. Actions you can't do (editing a
read-only page, for example) are not listed.

## Keyboard shortcuts of your own

![My account › Shortcuts, with Ctrl+P for search and commands](screenshots/custom-shortcuts.png)

*My account › Shortcuts* lists the shortcuts that work everywhere in the app, and lets you change them:

| Action | Default |
| --- | --- |
| Search and commands | Ctrl+K (⌘K on a Mac) |
| Show or hide the sidebar | Ctrl+\\ (⌘\\) |
| Today's note | Ctrl+Alt+J (⌃⌥J) |
| Quick capture | Ctrl+Alt+N (⌘⌥N) |

Click a shortcut, then press the new keys: a key with Ctrl, Alt or ⌘ (Shift can be added), or a function key alone
(F1 to F19). **Esc** cancels, **Delete** leaves the action without a shortcut, and the arrow next to a changed shortcut
puts the default back. A shortcut already given to another action is refused, as are those of the editor and text
boxes (Ctrl+A, B, C, D, E, I, U, V, X, Y, Z…). Used to Ctrl+P for searching? Give it to *Search and commands*: the
browser's printing then no longer opens with it, and pages are printed from their **⋯** menu.

The shortcuts are kept with your account, so they are the same on every computer and in the desktop app, and the
sidebar, the palette and the guided tour show yours. The editor's own shortcuts (bold, headings, moving blocks…) don't
change.

## Folding the sections of the sidebar

![The sidebar with Favorites folded, only its name and an arrow left](screenshots/sidebar-fold.png)

A click on the name of **Favorites**, of a space or of **Shared with me** in the sidebar folds it, leaving only its
name, and a second click unfolds it. Each section stays as you left it on this device.

## Search

Search looks in page titles and content, in attached files (PDF, images and scans, text files), and in the
**values of databases**: searching "Dupont" also finds the invoice whose "Customer" cell says Dupont. Such a result
shows the database and the row ("Invoices › INV-12"), with the matching cells under it ("Customer: Dupont · Status:
Paid"). Text, number, select, status, person, link, e-mail, phone, file and ID columns are searched.

![A search for "apple pie" between quotes, the phrase highlighted in the results](screenshots/search-exact-phrase.png)

Words are found wherever they are on the page, in any order. Put words between **double quotes** to find them as an
exact phrase: `"tarte aux pommes"` only finds the pages where these three words follow each other, in that order,
while `tarte pommes` finds every page with both. A phrase and other words can be mixed (`"aux pommes" recette`), a
quote left open already searches the phrase being typed, and the last word of a closed phrase must be whole
(`"aux pomme"` doesn't find "aux pommes"). Curly quotes and « » work too. The search of mini-sites works the same way.

### Filters

The filters under the search box narrow the results. They can be combined:

| Filter | What it keeps |
| --- | --- |
| Space | Pages of one space (shown when you belong to several). |
| Type | Pages, databases, database rows or files. |
| Database | Rows of one database. |
| Author | Pages created by you, or by someone else. |
| Edited | Pages changed in the last 24 hours, 7 days, 30 days or 12 months. |

With filters and no words, the latest changed pages that match are listed, for example "the rows of Invoices
changed in the last 7 days". The **×** at the end clears every filter.

### Saved searches

Once words or filters are set, **Save** (the bookmark next to the search box) keeps the search under a name. Saved
searches are listed when the box is empty: choose one to run it again, or remove it with its **×**. Each person has
their own.

The REST API (`GET /api/search`) and the MCP server's search take the same filters: see [API.md](API.md).

## Printing and saving as PDF

Choose **Print / Save as PDF** in the page menu (**…** at the top right), or press **Ctrl+P** (⌘P). Only the page is
printed: no sidebar, buttons or handles, on white even with the dark theme.

- Toggles are printed open, and databases print all their rows (not only the first ones loaded), in the view shown.
- Rows and blocks are not cut across two sheets.
- **New sheet before**: nothing, each heading 1, or each heading 1 and 2.
- **Write the address of links**: the address is printed after each link, for a paper copy.

To get a PDF, choose **Save as PDF** as the printer in the browser's print window. The PDF is made by the browser,
so nothing more runs on the server.

## Guests

To share a page with someone outside the team, without giving them access to the rest, open **Share** › **Invite a
guest**, type their e-mail address and choose what they may do: **Can view**, **Can comment** or **Can edit**
(never full access: a guest doesn't manage a page). They get an e-mail with a link valid 7 days; without e-mail set
up on the server, or to send it another way, copy the link shown. If the address already has an account, the page is
simply shared with it.

Until the person has made their account, the invitation shows in the share window as *Invitation pending*, with ✕ to
cancel it; inviting the same address again sends a new link. Putting the page in the trash makes the link stop
working.

A guest signs in like anyone, but only sees the pages shared with them and their subpages, listed under **Shared
with me**, which is their home. They have no personal space and no shared spaces, no inbox, tasks, library or
graph; in the people lists (sharing, mentions, person columns) they only see the people the page is shared with, and
they can't make API tokens, connect apps, import, nor share or publish a page. With **Can edit** they write in the
page and add subpages to it. Several pages can be shared with the same guest, from each page's share window.

Administrators see guests apart, in **Administration › Guests**, with the pages each one sees. **Make a member**
gives the person a personal space and lets them be added to spaces; the pages shared with them stay shared. The same
section has **Allow guests**: turned off, nobody can invite a guest, pending invitations stop working and guests can't
sign in, until it is turned on again.

## Groups of people

A group is a set of people (*Marketing*, *Accounting*, *Team A*…) to share with all at once. Groups are made by
administrators in **Administration › Groups**: type a name, **Create the group**, then open it to add people with
**Add someone…** or take them out with ✕. The same place renames or deletes a group and shows what it opens (its
spaces and pages, with the access). Guests are never in a group.

- **A shared space**: in the space's settings, the list under **Members** offers the groups after the people. A
  group is given the role *Editor*, *Commenter* or *Viewer*, never *Owner* (owners are named one by one). Everyone in
  the group then sees the space in their sidebar, with that role.
- **A page**: in **Share**, pick the group in the same list as people and choose the access. Its subpages are shared
  too, as for a person; the group shows with its number of members.
- **Mentions**: type `@` and the group's name in a page; everyone in the group who can read the page gets a
  notification (*Boris mentioned Marketing in…*), and a to-do with `@Marketing` shows in their **Tasks** when they
  filter on those mentioning them.

Someone's access is the best of their own and their groups': in a space as *Viewer* and in a group that edits it,
they edit. Someone added to a group later gets its access at once; someone taken out loses it (unless the space or
page is shared with them otherwise). Deleting a group closes what it opened, nothing else. Someone in a space only
through a group leaves it by leaving the group, so **Leave the space** asks an administrator to do it.

With SCIM (see [SSO.md](SSO.md)), the company's directory can make and fill groups itself; they are marked *From the
directory* in Administration.

## Public links: password and end date

**Share** › **Public link** gives an address anyone can open without an account, read-only. Under the address, two
options protect it:

- **Ask for a password**: type a password (at least 4 characters) and save. Visitors first see a small page asking
  for it; once typed, their browser remembers it for 12 hours, for this link only (the page, its subpages, its files
  and its databases). Changing the password asks every visitor again; unticking the box opens the link to anyone
  who has the address. The password is never shown again, only that there is one.
- **Stops working**: never, after 1, 7 or 30 days, or on a date (the end of that day). After the end, the address
  shows "This link has expired" and nothing of the page. In the share window the address is greyed and struck
  through, with **Extend by 7 days**; any other choice in the list works too. The address stays the same, so it
  works again as soon as it is extended.

Wrong passwords are limited to 10 a minute for each link, whoever types them. The answers of a protected link are not
kept in the browser's offline copy.

Public forms of buttons have the same two options, under their address (see [BUTTONS.md](BUTTONS.md#public-link)).

## Mini-sites

![A mini-site: its name, a search box and the list of its pages on the side, and the home page](screenshots/mini-site.png)

Under the public link, **Publish as a mini-site** turns the page and its subpages into a small website, for
documentation, a public wiki or a portfolio:

- the site's name (and the server's logo, when administrators gave it one) above a search box and the list of its
  pages, which stays on the side, and goes into a menu on phones;
- a trail of the pages above the one shown, and the previous and next pages at the bottom, in reading order;
- a search box (**/** or Ctrl+K goes to it) over the titles and text of the site's pages, never over other pages nor
  over the values of database rows;
- the site's own **colour**, over the buttons, links and selections, and a **title** and **description** for the
  browser tab and for the cards that chats and social networks show when the address is shared;
- a **preview image** for those cards: an image chosen for the site, or else the page's cover;
- a **domain of its own** (`docs.example.org`), when administrators allow them: point that name at the server
  (a CNAME record) and have the reverse proxy forward it to Nootion, with its HTTPS certificate. That domain then only
  shows the site, its pages at `/<page id>`; the public link keeps working too.

The site keeps the public link's password and end date: behind a password, shared-address cards only say the site's
name. **Administration › Mini-sites** lists the sites of the server and turns sites, or domains of their own, off;
sites turned off show as plain public pages.
