import type { FastifyPluginAsync } from "fastify";
import { journalDayInput, journalRangeQuery, journalSettingsInput, t } from "@nootion/shared";
import { forbidden, HttpError, parseBody, requireUser } from "../http.js";
import { ensureJournal, journalDays, openDailyNote, setJournalTemplate } from "../journal.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { pages } from "../db/schema.js";
import { eq } from "drizzle-orm";

/** Each user's daily notes: one page per day, under "Journal" in their personal space. */
export const journalRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** A guest has no personal space; with an API token, one that reaches it is needed. */
  const journalOf = (user: { id: string; role: string }, min: "viewer" | "editor") => {
    if (user.role === "guest") throw forbidden();
    const pageId = ensureJournal(db, user.id);
    requirePageRole(db, user.id, pageId, min);
    return pageId;
  };

  // The notes of a range of days (?from=2026-12-01&to=2026-12-31), for the calendar.
  app.get("/journal", async (req) => {
    const user = requireUser(req);
    journalOf(user, "viewer");
    const { from, to } = parseBody(journalRangeQuery, req.query);
    return journalDays(db, user.id, from, to);
  });

  // The note of a day, made from the template if it doesn't exist yet.
  app.post("/journal/day", async (req) => {
    const user = requireUser(req);
    journalOf(user, "editor");
    const { date } = parseBody(journalDayInput, req.body);
    return openDailyNote(db, app.collab, app.config.dataDir, user.id, date);
  });

  // The template new notes start from.
  app.put("/journal/settings", async (req) => {
    const user = requireUser(req);
    journalOf(user, "editor");
    const { templateId } = parseBody(journalSettingsInput, req.body);
    if (templateId) {
      const page = db.select({ template: pages.template, kind: pages.kind, deletedAt: pages.deletedAt }).from(pages).where(eq(pages.id, templateId)).get();
      if (!page?.template || page.kind !== "page" || page.deletedAt || !getPageRole(db, user.id, templateId)) {
        throw new HttpError(400, "bad_template", t("error.badTemplate"));
      }
    }
    setJournalTemplate(db, user.id, templateId);
    return { templateId };
  });
};
