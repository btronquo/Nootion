# Databases

This guide covers what goes beyond the basics of databases: opening rows in a side panel, moving cards on a board,
public forms that add rows, sub-items and dependencies, hiding the properties of a row's page, covers from a file
column, changing a column's type, keyboard navigation in tables, filling cells by dragging, searching a view,
arranging the view tabs, tabs showing another database, hiding the bar of filters and sorts, and currencies.

## Opening a row in a side panel

![A row of the Projects database open in a side panel, beside the table](screenshots/row-side-peek.png)

A row opens in a **side panel**, beside the page, instead of leaving it: from *Open* in a table, a card of a board,
gallery or list, the calendar, the timeline or the row menu, in a database's page as in a view inside a page. The
panel shows the row's icon, title, properties and content, all editable. It slides in from the right and closes with
its **»** button, Escape, or a click on the page beside it.

- Its buttons open the row as a full page, or in a new tab. Ctrl+click (⌘-click on a Mac) on *Open* still opens it in
  a new tab directly.
- The address keeps the row shown (`?peek=<row id>`): the link can be shared, and the browser's back button closes the
  panel.
- On phones, a row opens as its own page instead, with the database behind it: back returns there. A link with
  `?peek=` copied on a computer opens the row's page too. Public pages keep opening rows as pages.

## Moving cards on a board

![A card lifted above a board, a dashed place open where it will land](screenshots/board-drag.png)

Dragging a card is animated: the card follows the pointer, lifted and slightly tilted, a dashed place opens where it
would land and the other cards glide aside to make room. Dropped, it settles in place; cancelled (Escape, or dropped
outside), it glides back. When the view has no sort, a card can be dropped **between two cards**, in its column or
another one, and keeps that place. Inside a page, only the card follows the pointer, not the whole database. Nothing
moves when the system asks to reduce motion.

## Moving columns in a table

![A table column lifted and following the pointer, the other columns sliding aside](screenshots/table-column-drag.png)

A column is moved by dragging its header. The whole column, header and cells, lifts and follows the pointer; the other
columns slide aside to show where it will land, and once dropped it glides into its place. Near the edge of a table
wider than the page, it scrolls along. Escape puts the column back where it was; a plain click on the header still
opens its menu. The title column stays first. Nothing moves when the system asks to reduce motion.

## Public forms

![A public form: a title, a description, four questions and the send button](screenshots/database-form.png)

The **Form** button in a database's toolbar makes a page that anyone with its link can fill in, without an account.
Each answer becomes a **new row** of the database, added in the name of the person who made the form: sign-ups,
requests, surveys, applications…

![The settings of a public form: its link, "Accepting answers", a password, an end date, its texts and questions](screenshots/database-form-settings.png)

- **Questions are columns**: title, text, number, currency, percent, date, select, multi-select, status, checkbox,
  link, e-mail and phone. Each question has its own wording, a line of help, and can be **required**. People, files
  and relations can't be asked, so that the team's data is never shown to the public.
- **Questions that depend on an answer**: *Ask only if* an earlier question *is*, *is not*, *is answered* or *is
  empty*. Answers to questions that were hidden are not saved.
- **Texts**: the form's title, description and send button. After sending, a **thank-you page** (its own title and
  message, and *Send another answer* if wanted), or another address to send people to.
- **The link**: *Accepting answers* off keeps the link but says the form is closed. A **password** and an **end date**
  protect it as they protect a public link, and *Embed in a website* gives the `<iframe>` code to show it in another
  site. The number of answers shows in the settings, and *Preview* shows the form as people will see it, questions
  that depend on an answer included.
- **Robots** filling a field hidden from people are thanked and ignored, and answers are limited to 10 a minute
  from one address.
- *Remove the form* stops the link; the rows it created stay.

Making a form takes the right to edit the database. Making, pausing, protecting and removing a form are written in the
activity log. **Administration › Forms** lists the forms of the server (answers, author, closed, password) and turns
public forms off for the whole server: their links then say the form is unavailable. The [API](API.md#public-forms-of-databases) has the same
routes as the interface (`/api/databases/:id/form`, `/api/database-forms/:token`).

Forms of buttons, which can also have a public link, are another thing: they run the button's steps. See
[BUTTONS.md](BUTTONS.md#forms).

## Sub-items and dependencies

Two options of a database organise its rows among themselves. Both are in the **⋯** menu of the database's toolbar,
under "Organise rows", for people who can edit the database. Each adds two columns that link the rows of the
database to each other; turning the option off deletes those two columns (the rows stay).

### Sub-items

![A table with sub-items folded under their parent, with the share of sub-items done](screenshots/sub-items-table.png)

"Sub-items" adds a **Parent item** column and its twin, **Sub-items**. A row with a parent shows under it in tables,
indented, and a parent has an arrow to fold or unfold its sub-items (remembered in your browser) and the share of
them that is done, such as `1/3`. A row counts as done when its first status column is in the "Done" category, or,
without a status column, when its first checkbox is checked.

- To make a row a sub-item, pick its parent in the "Parent item" cell, or add rows to a parent's "Sub-items" cell.
  "Add a sub-item" in the row menu (right click or ⋮⋮) and on the row's page creates one directly.
- A row has one parent at most: given as the sub-item of another row, it leaves its previous parent. A row can't be
  placed inside its own sub-items.
- With filters, a matching sub-item keeps its parents visible, greyed out, so you see where it belongs. Sorts apply
  among the sub-items of each parent.
- A row opened as a page lists its sub-items with a progress bar, and a button to add one.
- Grouped tables, boards, lists, galleries and calendars show the rows flat. The two columns are ordinary
  relations: filters, rollups (for instance the share of sub-items done), formulas, exports and the API use them as
  any other relation.

### Dependencies

![A timeline with arrows from each task to the tasks waiting on it](screenshots/dependencies-timeline.png)

"Dependencies" adds a **Blocked by** column and its twin, **Blocking**. On a timeline, an arrow goes from the end of
each row's bar to the start of every row waiting on it; it turns red when a row starts before the row it waits on
ends. A row opened as a page says which rows it is still waiting on (those not done yet).

- Dependencies can't go round in a loop: a row can't end up waiting for itself, directly or through other rows.
- **When a row's dates move, move the rows it blocks too**: with this box ticked (under the option), moving the end
  of a row's date by some days moves the rows it blocks by as many days, then the rows they block, and so on, so the
  gaps between them stay. Changing only the start of a row moves nothing else. Times of day are kept.

## Hiding the properties of a row's page

![The page of a row: some properties under "4 more properties", and the visibility menu of one of them](screenshots/page-properties.png)

A row opened as a page lists its properties above its content. To keep pages clean:

- **One property at a time**: click its name on the page (or open its column menu in a table) and choose *Always show*,
  *Hide when empty* or *Always hide*. The choice applies to every page of the database. Hidden properties go under
  **N more properties**, which opens them for a moment (remembered on the device, for each database).
- **For yourself**: My account › Appearance › *Properties of database pages* shows them, folds them into a single
  "N properties" line, or hides them. The guided tour offers the same choice.
- **For one page, for everyone**: its ⋯ menu › *Properties* overrides each reader's choice (or goes back to it).
- Public pages follow the page's choice and leave out the hidden properties.


## Covers from a file column

![The menu of a file column with "Use as page cover" ticked](screenshots/file-property-cover.png)

A database can take each row's cover from one of its **file columns**, so that covers are managed like any other value:
open the column's menu (click its header in a table) and tick **Use as page cover**.

- The first **image** of each row's cell becomes its cover: on the row's page, on its card in a gallery, and on public
  pages. PDFs and other files in the cell are skipped.
- The cover **follows the column**: replace or reorder the images of a cell, and the row's cover changes with it. Its
  position (*Reposition*) is still the page's own.
- A row whose cell has **no image** keeps the cover set on its page, or, in a gallery, the first image of its content.
- On a row's page, the cover shows *From "Photo"* (the column's name) instead of *Change cover*: it is changed in the
  column.
- Nothing is lost: unticking the option brings back every cover set by hand. One file column at most holds the
  option; ticking it on another one moves it there.

![A gallery whose cards show the image of each row's "Photo" column](screenshots/file-property-cover-gallery.png)

## Changing a column's type

The type of a column changes in its menu, and its values are converted when they can be. Before anything changes, the
confirmation says how many values out of how many can't be converted and would be erased, so that no column is
emptied by surprise.

A text column changed into a date column reads:

- dates in figures: `2026-03-15`, `15/03/2026`, and `03/15/2026` month first when the column's dates can only be read
  that way;
- dates written out in full, as other tools export them, in the five interface languages: `18 October 2018`,
  `October 18, 2018 3:00 PM`, `jeudi 18 octobre 2018`, with a weekday, a time, or the end of a period
  (`October 18, 2018 → October 20, 2018`).

A value without a year, or a relative one such as "tomorrow", isn't guessed: it stays in the count of values that
would be erased. Spreadsheets imported as databases read their dates the same way. The MCP tools and the REST API
give the same count before changing a type (see [MCP](MCP.md) and [API](API.md)).

## Keyboard navigation in tables

A table view is driven like a spreadsheet:

- **Arrow keys** move from cell to cell (Ctrl/Cmd + arrow: to the edge of the table), scrolling the cell into view.
  **Home** and **End** go to the start or end of the row, with Ctrl/Cmd to the first or last cell of the table.
- **Enter** or **F2** edits the focused cell. **Enter** saves, **Escape** cancels; either way the cell keeps the focus,
  so the arrows go on to the next one.
- **Typing a character** on a cell replaces its value with what is typed (text, number, link, e-mail, phone), or
  searches the options of a select, multi-select or status cell. In a single choice, Enter picks the option and
  goes back to the cell.
- **Space** or **Enter** ticks a checkbox cell and presses a button cell.
- **Tab** and **Shift+Tab** walk along the row, then on to the next one. The table is a single tab stop: Tab from
  before it lands on the cell last visited, and Tab from its last cell goes on to what follows.

## Choosing options on a phone

On a phone, a select, multi-select, status, person, relation, date or file cell opens in a sheet that comes up from
the bottom of the screen, rather than in a small menu next to the cell:

![The Priority options of a row in a sheet at the bottom of a phone screen, High ticked, with "New option" and Done](screenshots/mobile-option-sheet.png)

- The keyboard stays closed: the list is ready to scroll and tap, with one large row per choice and a tick on the
  chosen ones. **Done**, a tap above the sheet, or Escape closes it.
- In a select or status, one tap picks the option and closes the sheet. A multi-select, a person or a relation stays
  open to tick several, until **Done**.
- The search field only appears when a column has more than 8 options, and only opens the keyboard when it is tapped.
  Otherwise **New option** opens it to type the name of a new one (not in a locked database).
- Relations always show their search, which is often needed in a long list of rows, without opening the keyboard.
- A date shows its fields, the end date and time switches and Clear in large rows. The phone's date picker only opens
  when a field is tapped. A file cell has large buttons to add, remove or delete files.

On a computer and a tablet, the menu next to the cell doesn't change.

## Filling cells by dragging

![A category cell's handle pulled down a column, the cells to fill outlined in blue](screenshots/table-fill-handle.png)

As in a spreadsheet, a cell's value can be copied to the cells above or below it. A small blue handle shows at the
bottom right of the cell under the pointer or with the focus: hold it, pull it down (or up) the column, and on release
every cell passed over takes that cell's value. Only that cell is copied, not the rest of its row.

- The cells to fill are outlined while dragging; **Escape** gives up without changing anything.
- Every column a person can type in can be filled: title, text, numbers, select, multi-select, status, dates, people,
  checkboxes, relations, files… Columns the database computes (formulas, rollups, unique IDs, created/edited by and
  time, buttons) have no handle.
- Cells that already have the value are left alone. A cell being typed in is saved first, and its new value is the one
  copied.
- The rows are those shown, in the view's order: with a filter, rows hidden by it are not filled.

## Acting on several rows

Rows can be ticked in every layout (table, board, gallery, list, calendar and timeline): the box shows when the
pointer is over a row, a card or a calendar entry, and Shift+click ticks one too (on a phone, a long press ticks it).
In a timeline the box is beside the row's title. While some are ticked, a click on a card, an entry or a bar ticks or
unticks it instead of opening it, and a bar above the view offers:

- **Edit**: pick a column, then the value every ticked row gets. Checkbox columns are ticked or unticked; select and
  status columns take one option; multi-select, relation and person columns can **add** options, related rows or
  people to the ones each row has, **remove** some, or **replace** them all (a two-way relation follows on the other
  side). **Clear** empties the column on every ticked row.
- **Apply a template**: adds one of the database's row templates to every ticked row, as described in
  [Applying a template to existing rows](#applying-a-template-to-existing-rows).
- **Select all**: ticks every row the view shows, so only the rows its filters and search leave.
- **Delete** moves the rows to the trash, and the cross (or **Escape**) unticks them all.

Every row is checked before any is changed: if one of them can't be edited (a locked row, or a row someone doesn't
have the right to change), none is. Automations run for each row changed.

## Applying a template to existing rows

![An empty row offering the database's templates, the default one first](screenshots/row-template-apply.png)

A row template is not only for new rows: it can be applied to rows that already exist, rows imported from other tools
for example.

- **An empty row** offers its database's templates under its properties, the default one first: pick one and its
  content, subpages and files are copied into the row.
- **A row with content** gets them from its page's menu (**⋯** › **Apply a template**), or from the row's menu in a
  view (right click, or its ⋮⋮ handle). The template's content goes **after** what the row already has: nothing is
  replaced or removed.
- **Several rows at once**: tick them and choose **Apply a template** in the bar above the view (or in the row menu).
  It is confirmed first, and each row gets the template as described above.

![Two ticked rows and the "Apply a template" menu of the selection bar](screenshots/row-template-bulk.png)

The template only **fills what is empty**: a cell that already has a value keeps it, and the row keeps its own title,
icon and cover when it has one (an empty title takes the template's). Computed columns, numbered IDs and sub-items are
left alone; a two-way relation filled by the template follows on the other side, and automations run for each row
changed. An empty row also takes the template's width, font and properties display; a row with content keeps its own.

Applying a template needs the right to edit the row: locked rows and rows someone can only read are left as they are,
and counted as skipped.

## Turning a database into a simple table

A database inside a page can become an ordinary table of the page, when its views, columns and row pages are more than
it needs: open the block's menu (its ⋮⋮ handle) and choose **Turn into simple table**.

![The menu of a database block, with "Turn into simple table" first](screenshots/simple-table-menu.png)

- The table has a header line with the column names, then a line per row with the text each cell shows: option names,
  formatted numbers and dates, people's names, the titles of related rows, the results of formulas and rollups.
- It follows the view shown in the block: its columns in their order (hidden ones are left out, buttons too) and its
  sort. Every row is kept, even those the view's filters hide.
- It is confirmed first, since the views, filters, column types and the content of each row's page don't come along.
  The database then goes to the **trash**, with its rows, where it can be restored.
- A **linked view**, or a database that only appears in this page, becomes a table too, but the database itself stays
  where it is: only the block changes. So does a database you may edit but not delete.

![The same rows, now an ordinary table of the page](screenshots/simple-table-result.png)

## Searching a view

The **magnifier** in a view's toolbar opens a search box: the rows of the view are filtered as you type, on top of the
view's own filters and sort, in every layout (table, board, list, gallery, calendar, timeline), on a database's page
as in a database inside a page, and on phones.

- Words are looked for in the row title, the text, URL, email and phone columns, and the names of the options chosen
  in select, multi-select and status columns. With several words, each must be found somewhere in the row. Case and
  accents are ignored.
- Escape, or the cross, empties the box and closes it. The search is not saved in the view: it is gone when the page
  is left.
- A row added while searching stays shown, even if it doesn't match yet.

## Arranging the view tabs

![The view tabs of a recipes database, each with its own icon, one being dragged to a new place](screenshots/view-tabs-icons.png)

- **Drag a tab** with the mouse to move it: a blue line shows where it will go, and Escape cancels. Tabs that wrap onto
  several lines can be moved from one line to another. The menu of the open tab (click it again) also has *Move left*
  and *Move right*, which work on a phone and with the keyboard.
- **An icon for each view**: the button beside the view's name in the same menu opens the icon picker, with emojis, the
  library of neutral icons and uploaded icons. *Back to the layout's icon* removes it.
- The order and the icons belong to the view: everyone sees them. In a linked view, they are those of its own views.
  Changing them takes the right to edit the database's views (or the page of a linked view).

## Tabs showing another database

![The "+" menu of the view tabs: a grid of layouts, then "Another data source"](screenshots/view-add-menu.png)

The **+** after the view tabs opens a grid of layouts (table, board, list, gallery, calendar, timeline) for a new view
of the database the open tab shows, named at the top of the menu: this database, or the other one of that tab.

![On the Pantry tab, the "+" menu makes views of the Pantry database](screenshots/view-add-menu-source.png) Below it, **Another data source** adds a tab that shows **another database**, among the tabs of this
one: recipes and the pantry side by side, say.

![Choosing the database the new tab shows, or making a new one](screenshots/view-source-picker.png)

- Pick a database of the same space (the search box filters them; Enter takes the first one), or **New database**: it is
  made next to this one (in the page showing it, for a linked view), named after what was typed.
- The tab is a view like the others: layout, icon, name, filters, sorts, groups and visible properties, set in its menu
  and in the toolbar. Its settings name the other database's columns. Its menu shows the database it comes from, and
  opens it.
- Its rows and columns are the other database's: adding or editing a row there changes that database, with the rights
  one has on it. The tab itself (its name, settings, place) belongs to this database, like its other views.
- **Someone who can't open the other database sees nothing of it**: the tab is left out for them, and they can't change
  it. When that database goes to the trash, the tab hides, and comes back when it is restored.
- On a public link, the tab shows only if the link publishes that database too.
- Duplicating the database keeps the tab (showing the copy when the other database was copied along). The tabs keep at
  least one view of the database's own rows. Exports from the tab export the other database, as the tab shows it; the
  database's own exports, widgets and *Turn into a simple table* use its own views.

![The Pantry tab among the views of the Recipes database](screenshots/view-other-source.png)

## Hiding the bar of filters and sorts

![The bar under the view tabs with a sort chip and a filter chip](screenshots/filter-sort-bar.png)

The filters and sorts of a view show as chips in a bar under its tabs: a sort is one chip (its column and direction, or
"2 sorts"), which opens the sort settings. Once a view has filters, a click on **Filter** hides that bar, and another
click shows it again; **Sort** does the same once it has sorts. The filters and sorts still apply while the bar is
hidden, and the Filter and Sort buttons stay blue to say so. Whether the bar is hidden is kept on this device, for each
view. New filters are added from *+ Filter* in the bar.

## Currencies

![My account, Language: the default currency set to GBP, British Pound](screenshots/default-currency.png)

A currency column's header and property show the sign of its currency: €, $, £, ¥, the Swiss franc, the rupee or the
lira, and a banknote for the others. The currency is chosen in the column's settings, among 25.

**My account › Language › Default currency** sets the currency that the currency columns you create start in, and the
formulas you show as a currency. Columns that already exist keep theirs.
