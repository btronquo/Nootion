import { mergeAttributes, Node, type Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { Details } from "@tiptap/extension-details";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { PageLinkView } from "./PageLinkView";
import { pageIdFromElement, titleFromElement } from "./pageLinks";
import { DatabaseBlockView } from "../database/DatabaseBlockView";
import { CalendarBlockView } from "../database/CalendarBlockView";
import { DateMentionView } from "./DateMentionView";
import { ButtonBlockView } from "./ButtonBlockView";
import { DrawingBlockView } from "./DrawingBlockView";
import { VideoBlockView } from "./VideoBlockView";
import { AudioBlockView } from "./AudioBlockView";
import { FileBlockView } from "../pdf/PdfBlockView";
import { TableOfContentsView } from "./TableOfContentsView";
import { columnsTemplate, validWidth } from "./columnResize";
import { closeEmptiedColumns, removeColumn } from "./emptyColumns";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { DatabaseRowsView, FavoritesListView, RecentPagesView, UpcomingEventsView } from "./HomeWidgets";
import { TasksListView } from "../tasks/TasksWidget";
import { ChartView } from "./widgets/Chart";
import { MetricView } from "./widgets/Metric";
import { ClockView, CountdownView, PomodoroView, ProgressView } from "./widgets/Time";
import { CarouselView, HabitView, QuoteView, WeatherView } from "./widgets/Extra";
import { customIconId, customIconUrl, DRAWING_DEFAULT_HEIGHT, drawingHeight, intlLocale, libraryIconName, reminderTime, t, videoSource } from "@nootion/shared";
import { styleCalloutIcon } from "../lib/libraryIcons";
import { formatMentionDate } from "../lib/reminders";
import { randomId } from "../lib/browser";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    video: { insertVideo: (src?: string) => ReturnType };
    audio: { insertAudio: (attrs?: { src: string; name: string }) => ReturnType };
    callout: { setCallout: () => ReturnType; setCalloutIcon: (pos: number, icon: string) => ReturnType };
    fileAttachment: { insertFile: (attrs: { url: string; name: string; size: number; mimeType: string }) => ReturnType };
    pageLink: { insertPageLink: (attrs: { pageId: string; title: string }) => ReturnType };
    databaseBlock: { insertDatabase: (pageId: string) => ReturnType; insertLinkedView: () => ReturnType };
    calendarBlock: { insertCalendar: () => ReturnType };
    widget: { insertWidget: (name: WidgetName) => ReturnType };
    toggle: { insertToggle: (level?: 1 | 2 | 3 | 4) => ReturnType };
    columns: { insertColumns: (count: number) => ReturnType };
    buttonBlock: { insertButton: () => ReturnType };
    drawing: { insertDrawing: () => ReturnType };
    dateMention: { insertDate: (attrs: { date: string; reminder?: number | null; remindUser?: string | null }) => ReturnType };
    userMention: { insertUserMention: (attrs: { userId: string | null; groupId?: string | null; name: string; by: string | null }) => ReturnType };
    tableOfContents: { insertTableOfContents: () => ReturnType };
  }
}

/** Event asking to change a callout's icon (CalloutIconMenu answers it): the callout's position, and where its icon is. */
export const CALLOUT_ICON_EVENT = "nootion:callout-icon";
export interface CalloutIconRequest {
  pos: number;
  rect: DOMRect;
}

/** Where a callout draws its icon (index.css: `top-4 left-4`, a line of `leading-7`). */
export const CALLOUT_ICON_BOX = { left: 16, top: 16, size: 28 };

/** How a callout's icon is drawn: an emoji (text), an uploaded image, a library icon, or nothing. */
function calloutIconAttrs(icon: string): Record<string, string> {
  const custom = customIconId(icon);
  // Ids made by the server: nothing else goes into the style.
  if (custom && /^[\w-]+$/.test(custom)) return { "data-icon": "image", style: `--callout-icon: url("${customIconUrl(custom)}")` };
  const name = libraryIconName(icon);
  if (name) {
    styleCalloutIcon(name);
    return { "data-icon": "library" };
  }
  return {};
}

/**
 * Highlighted block with an icon (or none), like Notion's callout. It can hold any blocks, as Notion's boxes do. Its
 * icon is an emoji, an image uploaded on the server ("icon:<id>") or a built-in icon ("lucide:<name>"); a click on it
 * (by who can edit) opens the icon picker.
 */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { emoji: { default: "💡" } };
  },
  parseHTML() {
    return [{ tag: "div[data-callout]", getAttrs: (el) => ({ emoji: (el as HTMLElement).dataset.emoji ?? "💡" }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const icon = String(node.attrs.emoji ?? "");
    return ["div", mergeAttributes(HTMLAttributes, { "data-callout": "", "data-emoji": icon, class: "callout", ...calloutIconAttrs(icon) }), 0];
  },
  addCommands() {
    return {
      setCallout:
        () =>
        ({ commands }) =>
          commands.wrapIn(this.name),
      setCalloutIcon:
        (pos, icon) =>
        ({ tr, dispatch }) => {
          if (tr.doc.nodeAt(pos)?.type.name !== this.name) return false;
          if (dispatch) tr.setNodeAttribute(pos, "emoji", icon);
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("calloutIcon"),
        props: {
          handleDOMEvents: {
            // The icon is drawn before the callout's text (::before), so a press on it lands on the callout itself.
            mousedown: (view, event) => {
              const el = event.target as HTMLElement;
              if (!view.editable || event.button !== 0 || !el.classList?.contains("callout") || !el.dataset.emoji) return false;
              const box = el.getBoundingClientRect();
              const left = box.left + CALLOUT_ICON_BOX.left;
              const top = box.top + CALLOUT_ICON_BOX.top;
              const inside =
                event.clientX >= left && event.clientX <= left + CALLOUT_ICON_BOX.size && event.clientY >= top && event.clientY <= top + CALLOUT_ICON_BOX.size;
              if (!inside) return false;
              const pos = view.posAtDOM(el, 0) - 1;
              if (view.state.doc.nodeAt(pos)?.type.name !== "callout") return false;
              event.preventDefault();
              const detail: CalloutIconRequest = { pos, rect: new DOMRect(left, top, CALLOUT_ICON_BOX.size, CALLOUT_ICON_BOX.size) };
              view.dom.dispatchEvent(new CustomEvent(CALLOUT_ICON_EVENT, { detail, bubbles: true }));
              return true;
            },
          },
        },
      }),
    ];
  },
});

export function formatSize(bytes: number): string {
  const [value, unit, digits] = bytes < 1024 ? [bytes, "byte", 0] : bytes < 1024 * 1024 ? [bytes / 1024, "kilobyte", 0] : [bytes / 1024 / 1024, "megabyte", 1];
  return new Intl.NumberFormat(intlLocale(), { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: digits }).format(value);
}

/** A downloadable file (PDF of an invoice, etc.). In the app, a PDF shows its pages (see PdfBlockView). */
export const FileAttachment = Node.create<{ preview: boolean }>({
  name: "fileAttachment",
  group: "block",
  atom: true,
  draggable: true,
  addOptions() {
    return { preview: false };
  },
  addAttributes() {
    return {
      url: { default: null },
      name: { default: "file" },
      size: { default: 0 },
      mimeType: { default: "" },
      // A PDF shows its pages in the page, until someone who can edit it hides them.
      preview: {
        default: true,
        parseHTML: (el) => el.dataset.preview !== "false",
        renderHTML: (attrs) => (attrs.preview === false ? { "data-preview": "false" } : {}),
      },
    };
  },
  addNodeView() {
    return this.options.preview ? ReactNodeViewRenderer(FileBlockView, { stopEvent: ({ event }) => !event.type.startsWith("drag") }) : null;
  },
  parseHTML() {
    return [{ tag: "a[data-file]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const { url, name, size } = node.attrs;
    // Files of this server or web addresses only: what other people wrote in the page never becomes a link that runs code.
    const href = typeof url === "string" && /^(\/api\/(attachments|public)\/|https?:\/\/)/i.test(url) ? `${url}?download` : undefined;
    return [
      "a",
      {
        "data-file": "",
        class: "file-attachment",
        href,
        target: "_blank",
        rel: "noopener",
        ...(HTMLAttributes["data-preview"] ? { "data-preview": "false" } : {}),
      },
      `📎 ${name} · ${formatSize(size)}`,
    ];
  },
  addCommands() {
    return {
      insertFile:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});

/**
 * Inline link to another page. In the app the title is looked up live (and hidden when the reader
 * has no access); in public views the stored attributes are rendered as-is.
 */
export const PageLink = Node.create<{ live: boolean; hrefFor: (pageId: string) => string }>({
  name: "pageLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { live: true, hrefFor: (id: string) => `/page/${id}` };
  },
  addAttributes() {
    // Read back from the HTML of a copy, so a pasted link (to a page or a database row) still leads to it.
    return {
      pageId: { default: null, parseHTML: pageIdFromElement },
      title: { default: "", parseHTML: titleFromElement },
    };
  },
  parseHTML() {
    // Ahead of the link mark (same tag, `a[href]`), which would otherwise turn a pasted mention into a plain web link.
    return [{ tag: "a[data-page-link]", priority: 60 }];
  },
  renderHTML({ node }) {
    const { pageId, title } = node.attrs;
    return [
      "a",
      {
        "data-page-link": pageId ?? "",
        "data-title": title ?? "",
        class: `page-link${pageId ? "" : " page-link-private"}`,
        href: pageId ? this.options.hrefFor(pageId) : undefined,
      },
      // Icon and title apart, so that only the title is underlined (index.css); the text still reads "📄 Title".
      ["span", { class: "page-link-icon" }, "📄"],
      " ",
      ["span", { class: "page-link-title" }, title || t("common.untitled")],
    ];
  },
  renderText({ node }) {
    return node.attrs.title || t("common.untitled");
  },
  addNodeView() {
    return this.options.live ? ReactNodeViewRenderer(PageLinkView, { as: "span" }) : null;
  },
  addCommands() {
    return {
      insertPageLink:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent([
            { type: this.name, attrs },
            { type: "text", text: " " },
          ]),
    };
  },
});

/**
 * A date written in the text ("@tomorrow 9am"). `date` is a day ("2026-11-15") or a day and time ("2026-11-15T09:00").
 * A reminder goes to `remindUser`, `reminder` minutes before the date; `remindAt` is that moment, worked out in the
 * time zone of the person who set it. `id` names the date for its reminder.
 */
export const DateMention = Node.create({
  name: "dateMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { id: { default: null }, date: { default: null }, reminder: { default: null }, remindAt: { default: null }, remindUser: { default: null } };
  },
  parseHTML() {
    return [{ tag: "span[data-date-mention]", getAttrs: (el) => ({ date: (el as HTMLElement).dataset.date || null }) }];
  },
  renderHTML({ node }) {
    const date = node.attrs.date as string | null;
    return ["span", { "data-date-mention": "", "data-date": date ?? "", class: "date-mention" }, date ? formatMentionDate(date) : ""];
  },
  renderText({ node }) {
    return node.attrs.date ? formatMentionDate(node.attrs.date) : "";
  },
  addNodeView() {
    return ReactNodeViewRenderer(DateMentionView, { as: "span" });
  },
  addCommands() {
    return {
      insertDate:
        ({ date, reminder = null, remindUser = null }) =>
        ({ commands }) =>
          commands.insertContent([
            {
              type: this.name,
              attrs: {
                id: randomId(),
                date,
                reminder: remindUser ? reminder : null,
                remindAt: remindUser && reminder !== null ? reminderTime(date, reminder).toISOString() : null,
                remindUser: reminder !== null ? remindUser : null,
              },
            },
            { type: "text", text: " " },
          ]),
    };
  },
});

/**
 * Database shown inside a page. The database itself is a child page; this block only says where it
 * appears. `publicToken` switches the view to the read-only public API.
 *
 * A linked view (`linked`) shows a database that lives elsewhere, with views of its own: they belong to this block,
 * named by `linkId` in the page being edited (`pageId`). Rows, columns and access are the database's.
 */
export const DatabaseBlock = Node.create<{ publicToken: string | null; pageId: string | null }>({
  name: "databaseBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() {
    return { publicToken: null, pageId: null };
  },
  addAttributes() {
    return {
      pageId: { default: null },
      linked: { default: false, parseHTML: (el) => el.dataset.linked === "true", renderHTML: (a) => (a.linked ? { "data-linked": "true" } : {}) },
      linkId: { default: null, parseHTML: (el) => el.dataset.linkId || null, renderHTML: (a) => (a.linkId ? { "data-link-id": a.linkId } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-database]", getAttrs: (el) => ({ pageId: (el as HTMLElement).dataset.database || null }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-database": node.attrs.pageId ?? "" }),
      node.attrs.linked ? t("linkedView.name") : t("common.database"),
    ];
  },
  addNodeView() {
    // The table handles its own clicks and keys.
    return ReactNodeViewRenderer(DatabaseBlockView, { stopEvent: () => true });
  },
  addCommands() {
    return {
      insertDatabase:
        (pageId) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { pageId } }, { type: "paragraph" }]),
      insertLinkedView:
        () =>
        ({ commands }) =>
          // The database is chosen in the block.
          commands.insertContent([{ type: this.name, attrs: { pageId: null, linked: true, linkId: randomId() } }, { type: "paragraph" }]),
    };
  },
});

/**
 * Calendar gathering the dated rows of several databases. `sources` lists them (see CalendarSource);
 * `id` names the block for its iCal feeds. `pageId` is the page being edited, `publicToken` the public link.
 */
export const CalendarBlock = Node.create<{ pageId: string | null; publicToken: string | null }>({
  name: "calendarBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() {
    return { pageId: null, publicToken: null };
  },
  addAttributes() {
    return {
      id: { default: null },
      sources: {
        default: [],
        parseHTML: (el) => {
          try {
            return JSON.parse(el.dataset.sources ?? "[]") as unknown;
          } catch {
            return [];
          }
        },
        renderHTML: (attrs) => ({ "data-sources": JSON.stringify(attrs.sources ?? []) }),
      },
      mode: { default: "month" },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-calendar]", getAttrs: (el) => ({ id: (el as HTMLElement).dataset.calendar || null }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-calendar": node.attrs.id ?? "" }), t("command.calendar")];
  },
  addNodeView() {
    // The calendar handles its own clicks, drags and keys.
    return ReactNodeViewRenderer(CalendarBlockView, { stopEvent: () => true });
  },
  addCommands() {
    return {
      insertCalendar:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { id: randomId(), sources: [] } }, { type: "paragraph" }]),
    };
  },
});

export type WidgetName =
  | "recentPages"
  | "favoritesList"
  | "tasksList"
  | "upcomingEvents"
  | "databaseRows"
  | "chart"
  | "metric"
  | "progressBar"
  | "countdown"
  | "pomodoro"
  | "habitTracker"
  | "clock"
  | "weather"
  | "quoteOfDay"
  | "imageCarousel";

/** A widget block (home page): no content of its own, it shows live data from its attributes. */
function widget(name: WidgetName, view: Parameters<typeof ReactNodeViewRenderer>[0], attrs: Record<string, unknown> = {}) {
  return Node.create<{ publicToken: string | null; pageId: string | null }>({
    name,
    group: "block",
    atom: true,
    draggable: true,
    selectable: true,
    addOptions() {
      return { publicToken: null, pageId: null };
    },
    addAttributes() {
      return Object.fromEntries(
        Object.entries(attrs).map(([key, value]) => [
          key,
          Array.isArray(value)
            ? {
                default: value,
                parseHTML: (el: HTMLElement) => {
                  try {
                    return JSON.parse(el.dataset[key] ?? "[]") as unknown;
                  } catch {
                    return value;
                  }
                },
                renderHTML: (a: Record<string, unknown>) => ({ [`data-${key}`]: JSON.stringify(a[key] ?? value) }),
              }
            : typeof value === "number"
              ? { default: value, parseHTML: (el: HTMLElement) => (el.hasAttribute(key) ? Number(el.getAttribute(key)) : value) }
              : typeof value === "boolean"
                ? { default: value, parseHTML: (el: HTMLElement) => (el.hasAttribute(key) ? el.getAttribute(key) === "true" : value) }
                : { default: value },
        ]),
      );
    },
    parseHTML() {
      return [{ tag: `div[data-widget="${name}"]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return ["div", mergeAttributes(HTMLAttributes, { "data-widget": name })];
    },
    addNodeView() {
      return ReactNodeViewRenderer(view, { stopEvent: () => true });
    },
  });
}

export const RecentPages = widget("recentPages", RecentPagesView);
export const FavoritesList = widget("favoritesList", FavoritesListView);
export const TasksList = widget("tasksList", TasksListView, { limit: 5 });
export const UpcomingEvents = widget("upcomingEvents", UpcomingEventsView, { sources: [], days: 14 });
export const DatabaseRows = widget("databaseRows", DatabaseRowsView, { databaseId: null, viewId: null, limit: 5 });
export const Chart = widget("chart", ChartView, {
  databaseId: null,
  viewId: null,
  kind: "bar",
  groupBy: null,
  measure: "count",
  fn: "sum",
  period: "month",
  cumulative: false,
  title: "",
});
export const Metric = widget("metric", MetricView, {
  mode: "aggregate",
  databaseId: null,
  viewId: null,
  rowId: null,
  property: null,
  fn: "count_all",
  label: "",
  icon: null,
  size: "m",
  color: "blue",
  rules: [],
  dateProp: null,
  period: "month",
  cumulative: false,
  invertTrend: false,
});
export const ProgressBar = widget("progressBar", ProgressView, {
  mode: "year",
  label: "",
  value: 0,
  goal: 100,
  databaseId: null,
  viewId: null,
  checkbox: null,
});
export const Countdown = widget("countdown", CountdownView, { target: "", label: "" });
export const Pomodoro = widget("pomodoro", PomodoroView, { work: 25, rest: 5, longRest: 15, rounds: 4 });
export const HabitTracker = widget("habitTracker", HabitView, { name: "", days: [], color: "green" });
export const Clock = widget("clock", ClockView, { timeZone: "", label: "", seconds: false });
export const Weather = widget("weather", WeatherView, { city: "", latitude: null, longitude: null });
export const QuoteOfDay = widget("quoteOfDay", QuoteView, { databaseId: null, viewId: null, authorProp: null });
export const ImageCarousel = widget("imageCarousel", CarouselView, { images: [], interval: 5, ratio: "16 / 9" });
/** Every widget block, configured together. */
export const WIDGETS = [
  RecentPages,
  FavoritesList,
  TasksList,
  UpcomingEvents,
  DatabaseRows,
  Chart,
  Metric,
  ProgressBar,
  Countdown,
  Pomodoro,
  HabitTracker,
  Clock,
  Weather,
  QuoteOfDay,
  ImageCarousel,
];

/** Inserts any widget (command shared by the widget nodes). */
export const WidgetCommands = Node.create({
  name: "widgetCommands",
  addCommands() {
    return {
      insertWidget:
        (name) =>
        ({ commands }) =>
          commands.insertContent([{ type: name }, { type: "paragraph" }]),
    };
  },
});

/**
 * Collapsible block (Notion's toggle), optionally with a heading as its summary. Whether it is open is
 * kept by each reader, not in the page: opening it doesn't change the page for others.
 */
export const Toggle = Details.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      level: {
        default: null,
        parseHTML: (el) => Number((el as HTMLElement).dataset.level) || null,
        renderHTML: (attrs) => (attrs.level ? { "data-level": attrs.level } : {}),
      },
    };
  },
  addCommands() {
    return {
      ...this.parent?.(),
      insertToggle:
        (level) =>
        ({ editor, chain }) => {
          const ok = chain()
            .insertContent({
              type: this.name,
              attrs: { level: level ?? null },
              content: [{ type: "detailsSummary" }, { type: "detailsContent", content: [{ type: "paragraph" }] }],
            })
            .run();
          // A new toggle opens at once, ready to be filled.
          if (ok) requestAnimationFrame(() => openToggleAtCursor(editor));
          return ok;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // Enter in the summary of an open toggle whose content is empty goes to that content, instead of adding a line.
      Enter: ({ editor }) => {
        const { $head } = editor.state.selection;
        if ($head.parent.type.name !== "detailsSummary") return this.parent?.().Enter?.({ editor }) ?? false;
        const content = editor.state.doc.nodeAt($head.after());
        const first = content?.firstChild;
        const dom = editor.view.nodeDOM($head.before(-1)) as HTMLElement | null;
        if (dom?.classList.contains("is-open") && content?.childCount === 1 && first?.type.name === "paragraph" && !first.content.size) {
          return editor.commands.setTextSelection($head.after() + 2);
        }
        return this.parent?.().Enter?.({ editor }) ?? false;
      },
    };
  },
}).configure({
  persist: false,
  renderToggleButton: ({ element, isOpen }) => {
    element.setAttribute("aria-label", isOpen ? t("toggle.collapse") : t("toggle.expand"));
    element.setAttribute("aria-expanded", String(isOpen));
  },
});

/** Opens the toggle the cursor is in (or just after), and puts the cursor in its summary. */
function openToggleAtCursor(editor: Editor) {
  const { $from } = editor.state.selection;
  let pos: number | null = null;
  for (let d = $from.depth; d > 0 && pos === null; d--) if ($from.node(d).type.name === "details") pos = $from.before(d);
  if (pos === null && $from.nodeBefore?.type.name === "details") pos = $from.pos - $from.nodeBefore.nodeSize;
  if (pos === null) return;
  const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
  const button = dom?.querySelector<HTMLButtonElement>(":scope > button");
  if (button && !dom!.classList.contains("is-open")) button.click();
  editor.commands.focus(pos + 2);
}

/** Blocks side by side. Put one under the other on narrow screens. */
export const Columns = Node.create({
  name: "columns",
  group: "block",
  content: "column+",
  isolating: true,
  defining: true,
  parseHTML() {
    return [{ tag: "div[data-columns]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const template = columnsTemplate(node);
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-columns": "", class: "columns" }, template ? { style: `grid-template-columns: ${template}` } : {}),
      0,
    ];
  },
  addNodeView() {
    // The widths are kept on the columns; their parent lays them out, so it follows each change of its content. A
    // column being resized gets its new width here straight away, without the editor reading the page back.
    return ({ node, HTMLAttributes }) => {
      let current = node;
      const dom = document.createElement("div");
      for (const [name, value] of Object.entries(mergeAttributes(HTMLAttributes, { "data-columns": "", class: "columns" })))
        if (value !== null && value !== undefined && value !== false) dom.setAttribute(name, String(value));
      const apply = () => (dom.style.gridTemplateColumns = columnsTemplate(current) ?? "");
      apply();
      return {
        dom,
        contentDOM: dom,
        update(next) {
          if (next.type !== current.type || !next.sameMarkup(current)) return false;
          current = next;
          apply();
          return true;
        },
        ignoreMutation: (m) => m.type === "attributes" && m.target === dom && m.attributeName === "style",
      };
    };
  },
  addCommands() {
    return {
      insertColumns:
        (count) =>
        ({ chain, tr }) => {
          const at = tr.selection.from;
          return chain()
            .insertContent([
              { type: this.name, content: Array.from({ length: count }, () => ({ type: "column", content: [{ type: "paragraph" }] })) },
              { type: "paragraph" },
            ])
            .command(({ tr }) => {
              // The cursor goes into the first column.
              let columns: number | null = null;
              tr.doc.nodesBetween(Math.max(0, at - 2), Math.min(tr.doc.content.size, at + 2), (node, pos) => {
                if (columns === null && node.type.name === this.name) columns = pos;
              });
              if (columns !== null) tr.setSelection(TextSelection.create(tr.doc, columns + 3));
              return true;
            })
            .run();
        },
    };
  },
  addProseMirrorPlugins() {
    return [closeEmptiedColumns];
  },
  addKeyboardShortcuts() {
    return {
      // Backspace in an empty column removes it; with a single column left, its blocks take the place of the columns.
      Backspace: ({ editor }) => {
        const { selection } = editor.state;
        const { $from, empty } = selection;
        if (!empty || $from.parentOffset !== 0 || $from.depth < 3) return false;
        const column = $from.node(-1);
        if (column.type.name !== "column" || $from.index(-1) !== 0) return false;
        if (column.childCount > 1 || column.firstChild!.content.size > 0 || column.firstChild!.type.name !== "paragraph") return false;
        const columnsPos = $from.before(-2);
        const index = $from.index(-2);
        const single = $from.node(-2).childCount <= 2;
        const from = $from.before(-1);
        const tr = removeColumn(editor.state.tr, columnsPos, index);
        // The cursor goes to the start of what took the columns' place, or else to the end of the previous column, or
        // the start of the next one.
        if (single) tr.setSelection(TextSelection.near(tr.doc.resolve(columnsPos + 1)));
        else tr.setSelection(TextSelection.near(tr.doc.resolve(index > 0 ? from - 1 : from + 1), index > 0 ? -1 : 1));
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
});

export const Column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  defining: true,
  addAttributes() {
    return {
      // Share of the row's width (0 to 1), as Notion's width_ratio; none: an equal share.
      width: {
        default: null,
        parseHTML: (el) => validWidth(el.getAttribute("data-width")),
        renderHTML: (attrs) => (validWidth(attrs.width) ? { "data-width": String(attrs.width) } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-column]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-column": "", class: "column" }), 0];
  },
});

/**
 * A button that runs steps (add a row, create a page, call a webhook…), optionally after a form. Its settings are in
 * `config`; `id` names it for the server, which reads the settings from the page when it is clicked.
 */
export const ButtonBlock = Node.create<{ pageId: string | null }>({
  name: "buttonBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() {
    return { pageId: null };
  },
  addAttributes() {
    return {
      id: { default: null },
      config: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse(el.dataset.config ?? "null") as unknown;
          } catch {
            return null;
          }
        },
        renderHTML: (attrs) => ({ "data-config": JSON.stringify(attrs.config ?? null) }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-button]", getAttrs: (el) => ({ id: (el as HTMLElement).dataset.button || null }) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-button": node.attrs.id ?? "" }),
      (node.attrs.config as { label?: string } | null)?.label || t("command.button"),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ButtonBlockView, { stopEvent: ({ event }) => !event.type.startsWith("drag") });
  },
  addCommands() {
    return {
      insertButton:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { id: randomId(), config: null } }, { type: "paragraph" }]),
    };
  },
  addProseMirrorPlugins() {
    // A copied button gets an id of its own: the server finds a button by its id.
    return [
      new Plugin({
        key: new PluginKey("buttonBlockIds"),
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((tr) => tr.docChanged)) return null;
          const seen = new Set<string>();
          const tr = state.tr;
          state.doc.descendants((n, pos) => {
            if (n.type.name !== this.name) return;
            const id = n.attrs.id as string | null;
            if (id && !seen.has(id)) seen.add(id);
            else tr.setNodeMarkup(pos, undefined, { ...n.attrs, id: randomId() });
          });
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});

/** "@Name": someone mentioned in the text, who gets a notification; or a group (`groupId`), and everyone in it does. `by` is who wrote it. */
export const UserMention = Node.create({
  name: "userMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { id: { default: null }, userId: { default: null }, groupId: { default: null }, name: { default: "" }, by: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-user-mention]",
        getAttrs: (el) => ({
          userId: (el as HTMLElement).dataset.userId || null,
          groupId: (el as HTMLElement).dataset.groupId || null,
          name: (el as HTMLElement).textContent?.replace(/^@/, "") ?? "",
        }),
      },
    ];
  },
  renderHTML({ node }) {
    const group = node.attrs.groupId ? { "data-group-id": node.attrs.groupId as string } : {};
    return ["span", { "data-user-mention": "", "data-user-id": node.attrs.userId ?? "", ...group, class: "user-mention" }, `@${node.attrs.name as string}`];
  },
  renderText({ node }) {
    return `@${node.attrs.name as string}`;
  },
  addCommands() {
    return {
      insertUserMention:
        ({ userId, groupId = null, name, by }) =>
        ({ commands }) =>
          commands.insertContent([
            { type: this.name, attrs: { id: randomId(), userId, groupId, name, by } },
            { type: "text", text: " " },
          ]),
    };
  },
});

/** Links to the page's headings, kept up to date. */
export const TableOfContents = Node.create({
  name: "tableOfContents",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  parseHTML() {
    return [{ tag: "div[data-table-of-contents]" }];
  },
  renderHTML() {
    return ["div", { "data-table-of-contents": "" }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TableOfContentsView);
  },
  addCommands() {
    return {
      insertTableOfContents:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name }, { type: "paragraph" }]),
    };
  },
});

/**
 * A drawing: freehand strokes and shapes, kept in the block (see DrawingStroke). It opens as a full-screen
 * whiteboard, where the canvas has no edges.
 */
export const Drawing = Node.create({
  name: "drawing",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      strokes: {
        default: [],
        parseHTML: (el) => {
          try {
            const v = JSON.parse(el.dataset.strokes ?? "[]") as unknown;
            return Array.isArray(v) ? v : [];
          } catch {
            return [];
          }
        },
        renderHTML: (attrs) => ({ "data-strokes": JSON.stringify(attrs.strokes ?? []) }),
      },
      height: {
        default: DRAWING_DEFAULT_HEIGHT,
        parseHTML: (el) => drawingHeight(el.dataset.height),
        renderHTML: (attrs) => ({ "data-height": String(attrs.height ?? DRAWING_DEFAULT_HEIGHT) }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-drawing]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-drawing": "" }), `🖌️ ${t("drawing.title")}`];
  },
  addNodeView() {
    // The drawing handles its own pointer and keyboard events; only drags (of the whole block) go to the editor.
    return ReactNodeViewRenderer(DrawingBlockView, { stopEvent: ({ event }) => !event.type.startsWith("drag") });
  },
  addCommands() {
    return {
      insertDrawing:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { strokes: [], height: DRAWING_DEFAULT_HEIGHT } }, { type: "paragraph" }]),
    };
  },
});

/**
 * An audio block: a sound file of the page (voice note, interview, recording…) in the browser's player, with its
 * speed. Sounds uploaded, pasted or dropped in a page land in one (see insertUploaded).
 */
export const Audio = Node.create<{ pageId: string | null }>({
  name: "audio",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() {
    return { pageId: null };
  },
  addAttributes() {
    return {
      src: { default: null, parseHTML: (el) => el.dataset.src || null, renderHTML: (attrs) => (attrs.src ? { "data-src": attrs.src } : {}) },
      name: { default: "", parseHTML: (el) => el.dataset.name || "", renderHTML: (attrs) => (attrs.name ? { "data-name": attrs.name } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-audio]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-audio": "" }), `🎧 ${node.attrs.name || t("audio.title")}`];
  },
  addNodeView() {
    return ReactNodeViewRenderer(AudioBlockView, { stopEvent: ({ event }) => !event.type.startsWith("drag") });
  },
  addCommands() {
    return {
      insertAudio:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { src: attrs?.src ?? null, name: attrs?.name ?? "" } }, { type: "paragraph" }]),
    };
  },
});

/**
 * A video: the player of a video site (YouTube, Vimeo… see videoSource) or a video file. A link to a video pasted
 * alone in an empty line becomes one.
 */
export const Video = Node.create<{ pageId: string | null }>({
  name: "video",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() {
    return { pageId: null };
  },
  addAttributes() {
    return { src: { default: null, parseHTML: (el) => el.dataset.src || null, renderHTML: (attrs) => (attrs.src ? { "data-src": attrs.src } : {}) } };
  },
  parseHTML() {
    return [{ tag: "div[data-video]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-video": "" }), `🎬 ${t("video.title")}`];
  },
  addNodeView() {
    return ReactNodeViewRenderer(VideoBlockView, { stopEvent: ({ event }) => !event.type.startsWith("drag") });
  },
  addCommands() {
    return {
      insertVideo:
        (src) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { src: src ?? null } }, { type: "paragraph" }]),
    };
  },
  addProseMirrorPlugins() {
    const type = this.type;
    return [
      new Plugin({
        key: new PluginKey("videoPaste"),
        props: {
          handlePaste(view, event) {
            const text = event.clipboardData?.getData("text/plain")?.trim() ?? "";
            if (!text || /\s/.test(text) || videoSource(text, window.location.hostname)?.kind !== "player") return false;
            const { $from, empty } = view.state.selection;
            if (!empty || $from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) return false;
            const pos = $from.before();
            // An empty line after it, to go on writing.
            const tr = view.state.tr.replaceWith(pos, $from.after(), [type.create({ src: text }), view.state.schema.nodes.paragraph!.create()]);
            tr.setSelection(TextSelection.create(tr.doc, pos + 2));
            view.dispatch(tr.scrollIntoView());
            view.focus();
            return true;
          },
        },
      }),
    ];
  },
});
