import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, gte, isNull, lt, lte } from "drizzle-orm";
import { journalTitle, t, type Journal, type JournalDay } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { pages, users, workspaceMembers, workspaces } from "./db/schema.js";
import { linkChildPage, type Collab } from "./collab.js";
import { getPageRole } from "./permissions.js";
import { copyTree } from "./templates.js";
import { toSummary } from "./pages.js";
import { startsFullWidth } from "./users.js";

/**
 * Daily notes: one page per day, under a "Journal" page at the top of the person's personal space. A note is found by
 * its day (pages.journal_date), not by its title, which people may change. The day comes from the person's device:
 * the server doesn't know their time zone, and "today" is the day they see.
 */

/** Id of the user's journal, created (or created again, if it was deleted) in their personal workspace. */
export function ensureJournal(db: Db, userId: string): string {
  const user = db.select({ journalPageId: users.journalPageId }).from(users).where(eq(users.id, userId)).get();
  if (user?.journalPageId && getPageRole(db, userId, user.journalPageId)) return user.journalPageId;
  const personal = db
    .select({ id: workspaces.id })
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaces.kind, "personal")))
    .get();
  if (!personal) throw new Error("No personal workspace");
  const id = randomUUID();
  db.transaction((tx) => {
    // Right under the inbox (-1), above the pages people make (0 and up).
    tx.insert(pages)
      .values({ id, workspaceId: personal.id, parentId: null, title: t("journal.title"), icon: "📔", position: -1, createdBy: userId })
      .run();
    tx.update(users).set({ journalPageId: id }).where(eq(users.id, userId)).run();
  });
  return id;
}

const dayColumns = { date: pages.journalDate, pageId: pages.id, title: pages.title };
const live = (journalId: string) => and(eq(pages.parentId, journalId), isNull(pages.deletedAt));
const asDay = (r: { date: string | null; pageId: string; title: string } | undefined): JournalDay | null =>
  r?.date ? { date: r.date, pageId: r.pageId, title: r.title } : null;

/** The note of a day, if there is one in the journal (the oldest, should a copy have been moved in). */
export function findDailyNote(db: Db, journalId: string, date: string): string | null {
  return (
    db
      .select({ id: pages.id })
      .from(pages)
      .where(and(live(journalId), eq(pages.journalDate, date)))
      .orderBy(asc(pages.createdAt))
      .get()?.id ?? null
  );
}

/** The template new notes start from, if it is still a page template the user can read. */
export function journalTemplate(db: Db, userId: string): string | null {
  const id = db.select({ id: users.journalTemplateId }).from(users).where(eq(users.id, userId)).get()?.id;
  if (!id) return null;
  const page = db.select({ template: pages.template, kind: pages.kind, deletedAt: pages.deletedAt }).from(pages).where(eq(pages.id, id)).get();
  return page?.template && page.kind === "page" && !page.deletedAt && getPageRole(db, userId, id) ? id : null;
}

/** The notes from `from` to `to`, with the nearest one on each side, for the calendar and the previous / next buttons. */
export function journalDays(db: Db, userId: string, from: string, to: string): Journal {
  const pageId = ensureJournal(db, userId);
  const days = db
    .select(dayColumns)
    .from(pages)
    .where(and(live(pageId), gte(pages.journalDate, from), lte(pages.journalDate, to)))
    .orderBy(asc(pages.journalDate), asc(pages.createdAt))
    .all()
    .map(asDay)
    .filter((d): d is JournalDay => !!d)
    // One note a day: the oldest, as findDailyNote.
    .filter((d, i, all) => i === 0 || all[i - 1]!.date !== d.date);
  const before = db
    .select(dayColumns)
    .from(pages)
    .where(and(live(pageId), lt(pages.journalDate, from)))
    .orderBy(desc(pages.journalDate))
    .get();
  const after = db
    .select(dayColumns)
    .from(pages)
    .where(and(live(pageId), gt(pages.journalDate, to)))
    .orderBy(asc(pages.journalDate))
    .get();
  return { pageId, templateId: journalTemplate(db, userId), days, before: asDay(before), after: asDay(after) };
}

/**
 * The note of a day, made if needed: titled with the date in the user's language, a copy of their template if they
 * chose one, and linked at the end of the journal page. Newer days sit higher in the page tree.
 */
export async function openDailyNote(db: Db, collab: Collab, dataDir: string, userId: string, date: string) {
  const journalId = ensureJournal(db, userId);
  const existing = findDailyNote(db, journalId, date);
  if (existing) return { page: toSummary(db.select().from(pages).where(eq(pages.id, existing)).get()!), created: false };
  const journal = db.select({ workspaceId: pages.workspaceId }).from(pages).where(eq(pages.id, journalId)).get()!;
  const templateId = journalTemplate(db, userId);
  // The newest first in the sidebar: 2026-12-11 sits above 2026-12-10, whatever the order they were made in.
  const position = -Number(date.replaceAll("-", ""));
  const title = journalTitle(date);
  const page = db
    .insert(pages)
    .values({
      id: randomUUID(),
      workspaceId: journal.workspaceId,
      parentId: journalId,
      title,
      icon: "🗓️",
      fullWidth: startsFullWidth(db, userId),
      position,
      createdBy: userId,
      journalDate: date,
    })
    .returning()
    .get();
  if (templateId) {
    const template = db.select({ icon: pages.icon, cover: pages.cover }).from(pages).where(eq(pages.id, templateId)).get();
    await copyTree(
      db,
      collab,
      dataDir,
      templateId,
      { workspaceId: page.workspaceId, parentId: page.id, position: 0, userId },
      { pageId: page.id, title, icon: template?.icon ?? page.icon, cover: template?.cover ?? null },
    );
  }
  await linkChildPage(collab, db, journalId, page);
  return { page: toSummary(db.select().from(pages).where(eq(pages.id, page.id)).get()!), created: true };
}

/** Chooses the template of new notes; null for empty pages. */
export function setJournalTemplate(db: Db, userId: string, templateId: string | null): void {
  db.update(users).set({ journalTemplateId: templateId }).where(eq(users.id, userId)).run();
}
