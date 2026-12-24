import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { asc, eq } from "drizzle-orm";
import { automationInput, PAGE_TRIGGERS, t } from "@nootion/shared";
import { automations, pages } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { listProperties } from "../databases.js";
import { toAutomation } from "../automations.js";

/** A database's automations (or a page's: pages added under it), set up by the people who may edit it. */
export const automationRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  function requireDatabase(userId: string, databaseId: string) {
    const { page } = requirePageRole(db, userId, databaseId, "editor");
    if (page.kind !== "database") throw notFound();
    return page;
  }

  /** A page that isn't a database (nor a row): its automations watch the pages added under it. */
  function requirePage(userId: string, pageId: string) {
    const { page } = requirePageRole(db, userId, pageId, "editor");
    if (page.kind !== "page") throw notFound();
    return page;
  }

  /** Where an automation is set: a database or a page. */
  function requireTarget(userId: string, id: string) {
    const { page } = requirePageRole(db, userId, id, "editor");
    if (page.kind !== "database" && page.kind !== "page") throw notFound();
    return page;
  }

  /** The trigger's column must exist, with the right type; a page only has "a page is added". */
  function checkTrigger(targetId: string, input: ReturnType<typeof automationInput.parse>) {
    const isPage = db.select({ kind: pages.kind }).from(pages).where(eq(pages.id, targetId)).get()?.kind === "page";
    if (isPage !== PAGE_TRIGGERS.includes(input.trigger.type)) throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
    if (input.trigger.type === "page_added") {
      // No row to change: the steps act on the page added.
      if (input.steps.some((s) => s.type === "update_row")) throw new HttpError(400, "bad_step", t("automation.pageNoRow"));
      return;
    }
    const databaseId = targetId;
    if (input.trigger.type === "row_added") return;
    if (input.trigger.type === "schedule") {
      const trigger = input.trigger;
      if (trigger.frequency === "weekly" && !trigger.weekdays.length) throw new HttpError(400, "no_weekday", t("recurrence.noWeekday"));
      try {
        new Intl.DateTimeFormat("en", { timeZone: trigger.timeZone });
      } catch {
        throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
      }
      if (trigger.endDate && trigger.endDate < trigger.startDate) throw new HttpError(400, "bad_trigger", t("automation.badEndDate"));
      // No row to change: as in Notion, a schedule adds rows, creates pages or calls webhooks.
      if (input.steps.some((s) => s.type === "update_row")) throw new HttpError(400, "bad_step", t("automation.scheduleNoRow"));
      return;
    }
    const prop = listProperties(db, databaseId).find((p) => p.id === (input.trigger as { propertyId: string }).propertyId);
    if (!prop || (input.trigger.type === "date_reached" && prop.type !== "date")) throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
  }

  /**
   * An automation runs later as whoever saved it, with all their rights. Saved with an API token, its steps may
   * therefore only name databases, pages and templates the token reaches: a token never sets up work outside its spaces.
   */
  function checkTargets(req: FastifyRequest, userId: string, input: ReturnType<typeof automationInput.parse>) {
    if (!req.tokenScope) return;
    for (const step of input.steps) {
      const targets = step.type === "add_row" ? [step.databaseId] : step.type === "create_page" ? [step.parentId, step.templateId] : [];
      for (const id of targets) if (id && !getPageRole(db, userId, id)) throw notFound();
    }
  }

  for (const [path, requireOwner] of [
    ["/databases/:id/automations", requireDatabase],
    ["/pages/:id/automations", requirePage],
  ] as const) {
    app.get<{ Params: { id: string } }>(path, async (req) => {
      const user = requireUser(req);
      const owner = requireOwner(user.id, req.params.id);
      const list = db.select().from(automations).where(eq(automations.databaseId, owner.id)).orderBy(asc(automations.createdAt)).all();
      return { automations: list.map((a) => toAutomation(db, a)) };
    });

    app.post<{ Params: { id: string } }>(path, async (req) => create(req, requireOwner(requireUser(req).id, req.params.id).id));
  }

  async function create(req: FastifyRequest, targetId: string) {
    const user = requireUser(req);
    const input = parseBody(automationInput, req.body);
    checkTrigger(targetId, input);
    checkTargets(req, user.id, input);
    const row = db
      .insert(automations)
      .values({
        id: randomUUID(),
        databaseId: targetId,
        name: input.name,
        enabled: input.enabled,
        trigger: input.trigger,
        steps: input.steps,
        createdBy: user.id,
      })
      .returning()
      .get();
    return { automation: toAutomation(db, row) };
  }

  function own(userId: string, id: string) {
    const row = db.select().from(automations).where(eq(automations.id, id)).get();
    if (!row) throw notFound();
    requireTarget(userId, row.databaseId);
    return row;
  }

  // Whoever changes an automation becomes the one it runs as.
  app.put<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const input = parseBody(automationInput, req.body);
    checkTrigger(current.databaseId, input);
    checkTargets(req, user.id, input);
    const row = db
      .update(automations)
      .set({ name: input.name, enabled: input.enabled, trigger: input.trigger, steps: input.steps, createdBy: user.id })
      .where(eq(automations.id, current.id))
      .returning()
      .get();
    return { automation: toAutomation(db, row!) };
  });

  // Pausing doesn't change who it runs as.
  app.post<{ Params: { id: string } }>("/automations/:id/enabled", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const { enabled } = parseBody(automationInput.pick({ enabled: true }).required(), req.body);
    const row = db.update(automations).set({ enabled }).where(eq(automations.id, current.id)).returning().get();
    return { automation: toAutomation(db, row!) };
  });

  app.delete<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    db.delete(automations).where(eq(automations.id, current.id)).run();
    return { ok: true };
  });
};
