import { randomUUID } from "node:crypto";
import {
  BUILTIN_TEMPLATES,
  localDay,
  TEMPLATE_FILE_FORMAT,
  TEMPLATE_FILE_VERSION,
  type BuiltinTemplate,
  type Locale,
  type PropertyType,
  type TemplateFile,
} from "@nootion/shared";
import type { ProseMirrorNode } from "./collab.js";
import { BUILTIN_TEXT, type BuiltinText } from "./gallery-builtins-text.js";

/*
 * The ready-made templates of the gallery, built in the reader's language each time they are used (their example
 * dates follow today). They are plain template files (see gallery.ts): the same code makes pages from them as from
 * a file someone imported.
 */

type N = ProseMirrorNode;
type Text = (key: keyof BuiltinText) => string;

const text = (s: string, ...marks: string[]): N => ({ type: "text", text: s, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: (N | string)[]): N => ({
  type: "paragraph",
  ...(content.length ? { content: content.map((c) => (typeof c === "string" ? text(c) : c)) } : {}),
});
const h = (level: number, s: string): N => ({ type: "heading", attrs: { level }, content: [text(s)] });
const ul = (...items: string[]): N => ({ type: "bulletList", content: items.map((s) => ({ type: "listItem", content: [p(s)] })) });
const ol = (...items: string[]): N => ({ type: "orderedList", content: items.map((s) => ({ type: "listItem", content: [p(s)] })) });
const tasks = (...items: string[]): N => ({ type: "taskList", content: items.map((s) => ({ type: "taskItem", attrs: { checked: false }, content: [p(s)] })) });
const callout = (emoji: string, ...content: (N | string)[]): N => ({ type: "callout", attrs: { emoji }, content: [p(...content)] });
const quote = (s: string): N => ({ type: "blockquote", content: [p(s)] });
const toggle = (summary: string, ...content: N[]): N => ({
  type: "details",
  content: [
    { type: "detailsSummary", content: [text(summary)] },
    { type: "detailsContent", content },
  ],
});
const table = (rows: string[][]): N => ({
  type: "table",
  content: rows.map((cells, i) => ({ type: "tableRow", content: cells.map((c) => ({ type: i === 0 ? "tableHeader" : "tableCell", content: [p(c)] })) })),
});
const doc = (...content: N[]): { type: "doc" } => ({ type: "doc", content }) as { type: "doc" };
const databaseBlock = (pageId: string): N => ({ type: "databaseBlock", attrs: { pageId } });
const pageLink = (pageId: string, title: string): N => p({ type: "pageLink", attrs: { pageId, title } });

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return localDay(d);
};

/** Builds one template file, page by page. */
class Builder {
  readonly file: TemplateFile;
  constructor(name: string, description: string, icon: string) {
    const root = randomUUID();
    this.file = {
      format: TEMPLATE_FILE_FORMAT,
      version: TEMPLATE_FILE_VERSION,
      name,
      description,
      icon,
      root,
      pages: [this.page(root, null, "page", name, icon, 0)],
      properties: [],
      views: [],
      files: [],
    };
  }

  private page(id: string, parentId: string | null, kind: "page" | "database" | "row", title: string, icon: string | null, position: number) {
    return {
      id,
      parentId,
      kind,
      title,
      icon,
      description: "",
      fullWidth: false,
      font: null,
      cover: null,
      coverPosition: 50,
      coverCredit: null,
      position,
      props: kind === "row" ? {} : null,
      template: false,
      defaultTemplateId: null,
      content: null,
    } satisfies TemplateFile["pages"][number];
  }

  get root() {
    return this.file.pages[0]!;
  }

  setContent(id: string, content: { type: "doc" }) {
    this.file.pages.find((x) => x.id === id)!.content = content;
  }

  subpage(title: string, icon: string, content: { type: "doc" }, parentId = this.root.id) {
    const id = randomUUID();
    const position = this.file.pages.filter((x) => x.parentId === parentId).length;
    this.file.pages.push({ ...this.page(id, parentId, "page", title, icon, position), content });
    return id;
  }

  database(title: string, icon: string, description = "", parentId = this.root.id) {
    const id = randomUUID();
    const position = this.file.pages.filter((x) => x.parentId === parentId).length;
    this.file.pages.push({ ...this.page(id, parentId, "database", title, icon, position), description, fullWidth: false });
    return new Table(this, id);
  }
}

const opt = (name: string, color: string, group?: "todo" | "in_progress" | "done") => ({ id: randomUUID(), name, color, ...(group ? { group } : {}) });
type Option = ReturnType<typeof opt>;

/** A database of the template: its columns, views and rows. */
class Table {
  constructor(
    private b: Builder,
    readonly id: string,
  ) {}

  column(name: string, type: PropertyType, config: Record<string, unknown> = {}) {
    const id = randomUUID();
    const position = this.b.file.properties.filter((x) => x.databaseId === this.id).length;
    this.b.file.properties.push({ id, databaseId: this.id, name, type, config, position });
    return id;
  }

  view(name: string, type: TemplateFile["views"][number]["type"], config: Record<string, unknown> = {}) {
    const id = randomUUID();
    const position = this.b.file.views.filter((x) => x.databaseId === this.id).length;
    this.b.file.views.push({ id, databaseId: this.id, name, type, config, position, ownerPageId: null, ownerBlockId: null });
    return id;
  }

  row(title: string, icon: string | null, values: Record<string, unknown>, content?: { type: "doc" }, template = false) {
    const id = randomUUID();
    // The title is the row page's own; it isn't kept among the cells.
    const titles = new Set(this.b.file.properties.filter((x) => x.type === "title").map((x) => x.id));
    const props = Object.fromEntries(Object.entries(values).filter(([key]) => !titles.has(key)));
    const position = this.b.file.pages.filter((x) => x.parentId === this.id).length;
    this.b.file.pages.push({
      id,
      parentId: this.id,
      kind: "row",
      title,
      icon,
      description: "",
      fullWidth: false,
      font: null,
      cover: null,
      coverPosition: 50,
      coverCredit: null,
      position,
      props,
      template,
      defaultTemplateId: null,
      content: content ?? null,
    });
    return id;
  }

  /** A row template, used for every new row. */
  defaultTemplate(title: string, icon: string | null, props: Record<string, unknown>, content: { type: "doc" }) {
    const id = this.row(title, icon, props, content, true);
    this.b.file.pages.find((x) => x.id === this.id)!.defaultTemplateId = id;
    return id;
  }
}

/* ---------- The templates ---------- */

function project(L: Text) {
  const b = new Builder(L("project.name"), L("project.description"), "🚀");
  const db = b.database(L("project.tasks"), "📋");
  const title = db.column(L("common.name"), "title");
  const todo = opt(L("project.todo"), "gray", "todo");
  const doing = opt(L("project.doing"), "blue", "in_progress");
  const done = opt(L("project.done"), "green", "done");
  const status = db.column(L("common.status"), "status", { options: [todo, doing, done] });
  const high = opt(L("project.high"), "red");
  const medium = opt(L("project.medium"), "orange");
  const low = opt(L("project.low"), "gray");
  const priority = db.column(L("project.priority"), "select", { options: [high, medium, low] });
  db.column(L("project.assignee"), "person");
  const due = db.column(L("project.dates"), "date", { includeTime: false });
  const progress = db.column(L("project.progress"), "percent", { showAs: "bar" });
  db.view(L("project.board"), "board", { groupBy: status });
  db.view(L("common.table"), "table", { sorts: [{ propertyId: due, direction: "asc" }] });
  db.view(L("project.timeline"), "timeline", { dateProperty: due, timelineScale: "week" });
  db.defaultTemplate(
    L("project.taskTemplate"),
    null,
    { [status]: todo.id },
    doc(h(2, L("project.goal")), p(), h(2, L("project.checklist")), tasks("", ""), h(2, L("common.notes")), p()),
  );
  const rows: [string, Option, Option, number, number, number][] = [
    [L("project.task1"), done, high, -10, -6, 100],
    [L("project.task2"), doing, high, -5, 7, 40],
    [L("project.task3"), todo, medium, 8, 12, 0],
  ];
  for (const [name, st, pr, from, to, pct] of rows) {
    db.row(name, null, { [title]: name, [status]: st.id, [priority]: pr.id, [due]: { start: day(from), end: day(to) }, [progress]: pct });
  }
  b.setContent(
    b.root.id,
    doc(
      callout("💡", L("project.intro")),
      h(2, L("project.overview")),
      table([
        [L("project.goal"), L("project.deadline"), L("project.owner")],
        [L("project.goalExample"), "", ""],
      ]),
      h(2, L("project.tasks")),
      databaseBlock(db.id),
      h(2, L("project.milestones")),
      tasks(L("project.milestone1"), L("project.milestone2"), L("project.milestone3")),
      h(2, L("common.notes")),
      p(),
    ),
  );
  return b.file;
}

function crm(L: Text, currency: string) {
  const b = new Builder(L("crm.name"), L("crm.description"), "🤝");
  const contacts = b.database(L("crm.contacts"), "👤");
  const cName = contacts.column(L("common.name"), "title");
  const company = contacts.column(L("crm.company"), "text");
  const role = contacts.column(L("crm.jobTitle"), "text");
  const email = contacts.column(L("crm.email"), "email");
  contacts.column(L("crm.phone"), "phone");
  const lastContact = contacts.column(L("crm.lastContact"), "date", { includeTime: false });
  contacts.view(L("common.table"), "table");
  contacts.view(L("crm.cards"), "gallery", { cardSize: "small" });

  const deals = b.database(L("crm.deals"), "💼");
  const dName = deals.column(L("common.name"), "title");
  const lead = opt(L("crm.lead"), "gray");
  const qualified = opt(L("crm.qualified"), "blue");
  const proposal = opt(L("crm.proposal"), "purple");
  const won = opt(L("crm.won"), "green");
  const lost = opt(L("crm.lost"), "red");
  const stage = deals.column(L("crm.stage"), "select", { options: [lead, qualified, proposal, won, lost] });
  const amount = deals.column(L("crm.amount"), "currency", { currency, decimals: 0 });
  const contact = deals.column(L("crm.contact"), "relation", { databaseId: contacts.id, twinPropertyId: null });
  const next = deals.column(L("crm.nextStep"), "text");
  const followUp = deals.column(L("crm.followUp"), "date", { includeTime: false });
  deals.column(L("project.owner"), "person");
  deals.view(L("crm.pipeline"), "board", { groupBy: stage, calculations: { [amount]: "sum" } });
  deals.view(L("common.table"), "table", { calculations: { [amount]: "sum" } });
  deals.view(L("crm.followUps"), "calendar", { dateProperty: followUp });

  const c1 = contacts.row(L("crm.contact1"), null, {
    [cName]: L("crm.contact1"),
    [company]: L("crm.company1"),
    [role]: L("crm.role1"),
    [email]: "camille@example.com",
    [lastContact]: { start: day(-3) },
  });
  const c2 = contacts.row(L("crm.contact2"), null, {
    [cName]: L("crm.contact2"),
    [company]: L("crm.company2"),
    [role]: L("crm.role2"),
    [email]: "sam@example.org",
    [lastContact]: { start: day(-12) },
  });
  deals.row(L("crm.deal1"), null, {
    [dName]: L("crm.deal1"),
    [stage]: proposal.id,
    [amount]: 4800,
    [contact]: [c1],
    [next]: L("crm.next1"),
    [followUp]: { start: day(2) },
  });
  deals.row(L("crm.deal2"), null, {
    [dName]: L("crm.deal2"),
    [stage]: qualified.id,
    [amount]: 1500,
    [contact]: [c2],
    [next]: L("crm.next2"),
    [followUp]: { start: day(9) },
  });

  b.setContent(
    b.root.id,
    doc(callout("💡", L("crm.intro")), h(2, L("crm.pipeline")), databaseBlock(deals.id), h(2, L("crm.contacts")), databaseBlock(contacts.id)),
  );
  return b.file;
}

function meeting(L: Text) {
  const b = new Builder(L("meeting.name"), L("meeting.description"), "📝");
  const db = b.database(L("meeting.meetings"), "🗓️");
  const title = db.column(L("common.name"), "title");
  const when = db.column(L("common.date"), "date", { includeTime: true });
  const team = opt(L("meeting.team"), "blue");
  const oneOnOne = opt(L("meeting.oneOnOne"), "purple");
  const client = opt(L("meeting.client"), "orange");
  const retro = opt(L("meeting.retro"), "green");
  const type = db.column(L("meeting.type"), "select", { options: [team, oneOnOne, client, retro] });
  db.column(L("meeting.attendees"), "person");
  db.view(L("common.table"), "table", { sorts: [{ propertyId: when, direction: "desc" }] });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: when });
  db.view(L("meeting.byType"), "board", { groupBy: type });
  const body = (agenda: string[], decided: string[], actions: string[]) =>
    doc(
      h(2, L("meeting.agenda")),
      ul(...agenda),
      h(2, L("common.notes")),
      p(),
      h(2, L("meeting.decisions")),
      ul(...decided),
      h(2, L("meeting.actions")),
      tasks(...actions),
    );
  db.defaultTemplate(L("meeting.template"), null, { [type]: team.id }, body([""], [""], [""]));
  const name = L("meeting.example");
  db.row(
    name,
    null,
    { [title]: name, [when]: { start: `${day(-1)}T10:00` }, [type]: team.id },
    body([L("meeting.agenda1"), L("meeting.agenda2")], [L("meeting.decision1")], [L("meeting.action1"), L("meeting.action2")]),
  );
  b.setContent(b.root.id, doc(callout("💡", L("meeting.intro")), databaseBlock(db.id)));
  return b.file;
}

function wiki(L: Text) {
  const b = new Builder(L("wiki.name"), L("wiki.description"), "📚");
  const start = b.subpage(
    L("wiki.start"),
    "👋",
    doc(
      p(L("wiki.startIntro")),
      h(2, L("wiki.whoWeAre")),
      p(L("wiki.whoWeAreText")),
      h(2, L("wiki.firstWeek")),
      tasks(L("wiki.week1"), L("wiki.week2"), L("wiki.week3"), L("wiki.week4")),
      h(2, L("wiki.whoToAsk")),
      table([
        [L("wiki.topic"), L("wiki.person")],
        [L("wiki.topic1"), ""],
        [L("wiki.topic2"), ""],
      ]),
    ),
  );
  const glossary = b.subpage(
    L("wiki.glossary"),
    "📖",
    doc(
      p(L("wiki.glossaryIntro")),
      table([
        [L("wiki.term"), L("wiki.definition")],
        [L("wiki.term1"), L("wiki.definition1")],
        [L("wiki.term2"), L("wiki.definition2")],
      ]),
    ),
  );
  const db = b.database(L("wiki.articles"), "📄", L("wiki.articlesDescription"));
  const title = db.column(L("common.name"), "title");
  const guides = opt(L("wiki.guides"), "blue");
  const processes = opt(L("wiki.processes"), "purple");
  const reference = opt(L("wiki.reference"), "green");
  const category = db.column(L("wiki.category"), "select", { options: [guides, processes, reference] });
  db.column(L("project.owner"), "person");
  const reviewed = db.column(L("wiki.reviewed"), "date", { includeTime: false });
  db.view(L("wiki.byCategory"), "board", { groupBy: category });
  db.view(L("common.table"), "table", { sorts: [{ propertyId: reviewed, direction: "asc" }] });
  db.defaultTemplate(
    L("wiki.articleTemplate"),
    null,
    {},
    doc(callout("📌", L("wiki.summaryHint")), h(2, L("wiki.context")), p(), h(2, L("wiki.steps")), ol("", ""), h(2, L("wiki.seeAlso")), p()),
  );
  const a1 = L("wiki.article1");
  db.row(
    a1,
    "✍️",
    { [title]: a1, [category]: guides.id, [reviewed]: { start: day(-20) } },
    doc(
      callout("📌", L("wiki.article1Summary")),
      h(2, L("wiki.steps")),
      ol(L("wiki.article1Step1"), L("wiki.article1Step2"), L("wiki.article1Step3")),
      toggle(L("wiki.faq"), p(L("wiki.faqAnswer"))),
    ),
  );
  const a2 = L("wiki.article2");
  db.row(a2, "🧰", { [title]: a2, [category]: reference.id, [reviewed]: { start: day(-60) } }, doc(ul(L("wiki.tool1"), L("wiki.tool2"), L("wiki.tool3"))));
  b.setContent(
    b.root.id,
    doc(
      callout("👋", L("wiki.intro")),
      h(2, L("wiki.startHere")),
      pageLink(start, L("wiki.start")),
      pageLink(glossary, L("wiki.glossary")),
      h(2, L("wiki.articles")),
      databaseBlock(db.id),
      quote(L("wiki.tip")),
    ),
  );
  return b.file;
}

function journal(L: Text) {
  const b = new Builder(L("journal.name"), L("journal.description"), "📔");
  const db = b.database(L("journal.entries"), "🖋️");
  const title = db.column(L("common.name"), "title");
  const date = db.column(L("common.date"), "date", { includeTime: false });
  const great = opt(L("journal.great"), "green");
  const good = opt(L("journal.good"), "blue");
  const okay = opt(L("journal.okay"), "yellow");
  const hard = opt(L("journal.hard"), "red");
  const mood = db.column(L("journal.mood"), "select", { options: [great, good, okay, hard] });
  const tags = db.column(L("journal.tags"), "multi_select", {
    options: [
      opt(L("journal.tagWork"), "blue"),
      opt(L("journal.tagFamily"), "pink"),
      opt(L("journal.tagHealth"), "green"),
      opt(L("journal.tagIdeas"), "purple"),
    ],
  });
  db.view(L("journal.list"), "list", { sorts: [{ propertyId: date, direction: "desc" }] });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: date });
  db.view(L("journal.moods"), "board", { groupBy: mood });
  const prompts = (grateful: string[], highlight: string, better: string, tomorrow: string[]) =>
    doc(
      h(3, L("journal.grateful")),
      ul(...grateful),
      h(3, L("journal.highlight")),
      p(highlight),
      h(3, L("journal.better")),
      p(better),
      h(3, L("journal.tomorrow")),
      tasks(...tomorrow),
    );
  db.defaultTemplate(L("journal.template"), null, {}, prompts(["", "", ""], "", "", [""]));
  const name = L("journal.example");
  db.row(
    name,
    "☀️",
    { [title]: name, [date]: { start: day(0) }, [mood]: good.id, [tags]: [] },
    prompts([L("journal.grateful1"), L("journal.grateful2")], L("journal.highlight1"), L("journal.better1"), [L("journal.tomorrow1")]),
  );
  b.setContent(b.root.id, doc(callout("💡", L("journal.intro")), databaseBlock(db.id)));
  return b.file;
}

function reading(L: Text) {
  const b = new Builder(L("reading.name"), L("reading.description"), "📚");
  const db = b.database(L("reading.library"), "📖");
  const title = db.column(L("reading.title"), "title");
  const author = db.column(L("reading.author"), "text");
  const book = opt(L("reading.book"), "brown");
  const article = opt(L("reading.article"), "blue");
  const podcast = opt(L("reading.podcast"), "purple");
  const type = db.column(L("reading.type"), "select", { options: [book, article, podcast] });
  const toRead = opt(L("reading.toRead"), "gray", "todo");
  const readingNow = opt(L("reading.reading"), "blue", "in_progress");
  const finished = opt(L("reading.finished"), "green", "done");
  const status = db.column(L("common.status"), "status", { options: [toRead, readingNow, finished] });
  const stars = ["⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"].map((s) => opt(s, "yellow"));
  const rating = db.column(L("reading.rating"), "select", { options: stars });
  const finishedOn = db.column(L("reading.finishedOn"), "date", { includeTime: false });
  db.column(L("reading.link"), "url");
  db.view(L("reading.shelf"), "board", { groupBy: status });
  db.view(L("reading.covers"), "gallery", { cardSize: "small" });
  db.view(L("common.table"), "table");
  db.defaultTemplate(
    L("reading.template"),
    null,
    { [type]: book.id, [status]: toRead.id },
    doc(h(2, L("reading.summary")), p(), h(2, L("reading.ideas")), ul(""), h(2, L("reading.quotes")), quote("")),
  );
  const books: [string, string, Option, number | null, number | null][] = [
    [L("reading.book1"), L("reading.author1"), finished, 4, -14],
    [L("reading.book2"), L("reading.author2"), readingNow, null, null],
    [L("reading.book3"), L("reading.author3"), toRead, null, null],
  ];
  for (const [name, by, st, stars_, on] of books) {
    db.row(name, "📕", {
      [title]: name,
      [author]: by,
      [type]: book.id,
      [status]: st.id,
      ...(stars_ !== null ? { [rating]: stars[stars_]!.id } : {}),
      ...(on !== null ? { [finishedOn]: { start: day(on) } } : {}),
    });
  }
  b.setContent(b.root.id, doc(callout("💡", L("reading.intro")), databaseBlock(db.id)));
  return b.file;
}

function budget(L: Text, currency: string) {
  const b = new Builder(L("budget.name"), L("budget.description"), "💰");
  const db = b.database(L("budget.transactions"), "💸");
  const title = db.column(L("common.name"), "title");
  const amount = db.column(L("crm.amount"), "currency", { currency, decimals: 2 });
  const income = opt(L("budget.income"), "green");
  const expense = opt(L("budget.expense"), "red");
  const type = db.column(L("budget.type"), "select", { options: [income, expense] });
  const cats = {
    salary: opt(L("budget.salary"), "green"),
    housing: opt(L("budget.housing"), "brown"),
    food: opt(L("budget.food"), "orange"),
    transport: opt(L("budget.transport"), "blue"),
    leisure: opt(L("budget.leisure"), "pink"),
    health: opt(L("budget.health"), "purple"),
    other: opt(L("budget.other"), "gray"),
  };
  const category = db.column(L("budget.category"), "select", { options: Object.values(cats) });
  const date = db.column(L("common.date"), "date", { includeTime: false });
  db.column(L("budget.paid"), "checkbox");
  db.view(L("common.table"), "table", { sorts: [{ propertyId: date, direction: "desc" }], calculations: { [amount]: "sum" } });
  const expensesView = db.view(L("budget.expenses"), "table", {
    filters: [{ propertyId: type, operator: "is", value: expense.id }],
    calculations: { [amount]: "sum" },
    groupBy: category,
  });
  const incomesView = db.view(L("budget.incomes"), "table", {
    filters: [{ propertyId: type, operator: "is", value: income.id }],
    calculations: { [amount]: "sum" },
  });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: date });
  const rows: [string, number, Option, Option, number][] = [
    [L("budget.row1"), 2500, income, cats.salary, -10],
    [L("budget.row2"), 850, expense, cats.housing, -9],
    [L("budget.row3"), 124.6, expense, cats.food, -6],
    [L("budget.row4"), 75, expense, cats.transport, -5],
    [L("budget.row5"), 32, expense, cats.leisure, -2],
  ];
  for (const [name, value, kind, cat, when] of rows) {
    db.row(name, null, { [title]: name, [amount]: value, [type]: kind.id, [category]: cat.id, [date]: { start: day(when) } });
  }
  b.setContent(
    b.root.id,
    doc(
      callout("💡", L("budget.intro")),
      h(2, L("budget.overview")),
      {
        type: "columns",
        content: [
          [incomesView, L("budget.incomes"), "💰", "green", false],
          [expensesView, L("budget.expenses"), "💸", "red", true],
        ].map(([viewId, label, icon, color, invertTrend]) => ({
          type: "column",
          content: [
            {
              type: "metric",
              attrs: {
                mode: "aggregate",
                databaseId: db.id,
                viewId,
                rowId: null,
                property: amount,
                fn: "sum",
                label,
                icon,
                size: "m",
                color,
                rules: [],
                dateProp: date,
                period: "month",
                cumulative: false,
                invertTrend,
              },
            },
          ],
        })),
      },
      {
        type: "columns",
        content: [
          {
            type: "column",
            content: [{ type: "chart", attrs: { databaseId: db.id, viewId: expensesView, kind: "donut", groupBy: category, measure: amount } }],
          },
          { type: "column", content: [{ type: "chart", attrs: { databaseId: db.id, viewId: null, kind: "column", groupBy: type, measure: amount } }] },
        ],
      },
      h(2, L("budget.transactions")),
      databaseBlock(db.id),
    ),
  );
  return b.file;
}

const CATEGORY: Record<BuiltinTemplate, "work" | "personal"> = {
  project: "work",
  crm: "work",
  meeting: "work",
  wiki: "work",
  journal: "personal",
  reading: "personal",
  budget: "personal",
};
export const builtinCategory = (key: BuiltinTemplate) => CATEGORY[key];

/** The currency of the examples: the euro, but the dollar in English. */
const currencyOf = (locale: Locale) => (locale === "en" ? "USD" : "EUR");

/** A ready-made template, in that language. */
export function builtinTemplate(key: BuiltinTemplate, locale: Locale): TemplateFile {
  const dict = BUILTIN_TEXT[locale] ?? BUILTIN_TEXT.en;
  const L: Text = (k) => dict[k] ?? BUILTIN_TEXT.en[k];
  switch (key) {
    case "project":
      return project(L);
    case "crm":
      return crm(L, currencyOf(locale));
    case "meeting":
      return meeting(L);
    case "wiki":
      return wiki(L);
    case "journal":
      return journal(L);
    case "reading":
      return reading(L);
    case "budget":
      return budget(L, currencyOf(locale));
  }
}

export const isBuiltinTemplate = (key: string): key is BuiltinTemplate => (BUILTIN_TEMPLATES as readonly string[]).includes(key);
