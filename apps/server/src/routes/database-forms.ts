import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  databaseFormConfigSchema,
  databaseFormInput,
  isLocale,
  defaultFormConfig,
  isAnswered,
  publicLinkUnlockInput,
  submitDatabaseFormInput,
  t,
  usableQuestions,
  visibleQuestions,
  type AdminDatabaseForm,
  type CellValue,
  type DatabaseFormInfo,
  type DatabaseProperty,
  type FormQuestion,
  type PublicDatabaseForm,
  type PublicFormQuestion,
  type SubmitDatabaseFormResult,
} from "@nootion/shared";
import { databaseForms, pages, users } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { getChain, isTrashed, requirePageRole } from "../permissions.js";
import { listProperties } from "../databases.js";
import { getInstanceSettings } from "../settings.js";
import { audit } from "../audit.js";
import { verifyPassword } from "../auth/password.js";
import { actingAs } from "../buttons.js";
import { requestLocale, withLocale } from "../i18n.js";
import { isExpired, protectionInfo, protectionUpdate, requireOpen, setUnlockCookie, tooManyAttempts, unlockLimiter } from "../public-access.js";

type FormRow = typeof databaseForms.$inferSelect;

/** The stored settings, read again through the schema (columns removed since are dropped by usableQuestions). */
const configOf = (row: FormRow) => databaseFormConfigSchema.parse(row.config ?? {});

const formUrl = (app: FastifyInstance, token: string) => `${app.config.appUrl}/form/${token}`;

function info(app: FastifyInstance, row: FormRow): DatabaseFormInfo {
  return { token: row.token, url: formUrl(app, row.token), config: configOf(row), accepting: row.accepting, responses: row.responses, ...protectionInfo(row) };
}

/** The question's text: its own, or the column's name. */
const labelOf = (question: FormQuestion, property: DatabaseProperty) => question.label || property.name;

/** A question as the visitor gets it. */
function publicQuestion(question: FormQuestion, property: DatabaseProperty): PublicFormQuestion {
  return {
    id: property.id,
    type: property.type,
    label: labelOf(question, property),
    help: question.help,
    required: question.required,
    condition: question.condition,
    ...(property.config.options ? { options: property.config.options.map(({ id, name, color }) => ({ id, name, color })) } : {}),
    ...(property.type === "date" && property.config.includeTime ? { includeTime: true } : {}),
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The cell a visitor's answer becomes, checked against its column; throws a 400 naming the question when it doesn't
 * fit. Options are given by id, dates as written by a date field.
 */
function answerCell(property: DatabaseProperty, label: string, raw: unknown): CellValue {
  const bad = () => new HttpError(400, "invalid_answer", t("dbForm.invalidAnswer", { label }));
  const text = (max: number) => {
    if (typeof raw !== "string") throw bad();
    const v = raw.trim();
    if (v.length > max) throw bad();
    return v;
  };
  const optionIds = new Set((property.config.options ?? []).map((o) => o.id));
  switch (property.type) {
    case "title":
      return text(500);
    case "text":
      return text(20000);
    case "url":
      return text(2000);
    case "phone":
      return text(50);
    case "email": {
      const v = text(254);
      if (!EMAIL.test(v)) throw bad();
      return v;
    }
    case "number":
    case "currency":
    case "percent": {
      const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.replace(/\s/g, "").replace(",", ".")) : NaN;
      if (!Number.isFinite(n)) throw bad();
      return n;
    }
    case "date": {
      if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(raw)) throw bad();
      return { start: raw, end: null };
    }
    case "checkbox":
      if (typeof raw !== "boolean") throw bad();
      return raw;
    case "select":
    case "status":
      if (typeof raw !== "string" || !optionIds.has(raw)) throw bad();
      return raw;
    case "multi_select": {
      if (!Array.isArray(raw) || raw.length > 100 || raw.some((v) => typeof v !== "string" || !optionIds.has(v))) throw bad();
      return [...new Set(raw as string[])];
    }
    default:
      throw bad();
  }
}

/** The row's values from the visitor's answers: only the questions asked, the required ones answered. */
export function answersToValues(
  config: ReturnType<typeof configOf>,
  properties: DatabaseProperty[],
  answers: Record<string, unknown>,
): Record<string, CellValue> {
  const usable = usableQuestions(config, properties);
  const byId = new Map(usable.map((u) => [u.property.id, u]));
  // Conditions are read on the answers as given, then again once hidden questions are left out.
  const asked = visibleQuestions(
    usable.map((u) => ({ id: u.property.id, condition: u.question.condition })),
    answers,
  );
  const values: Record<string, CellValue> = {};
  for (const { id } of asked) {
    const { question, property } = byId.get(id)!;
    const label = labelOf(question, property);
    const raw = answers[id];
    if (!isAnswered(raw)) {
      if (question.required) throw new HttpError(400, "answer_required", t("dbForm.answerRequired", { label }));
      continue;
    }
    values[id] = answerCell(property, label, raw);
  }
  return values;
}

/** A database's public form, made and changed by its editors. */
export const databaseFormRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  const requireDatabase = (userId: string, id: string) => {
    const access = requirePageRole(db, userId, id, "editor");
    if (access.page.kind !== "database") throw notFound();
    return access;
  };
  const find = (databaseId: string) => db.select().from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();

  app.get<{ Params: { id: string } }>("/databases/:id/form", async (req) => {
    const user = requireUser(req);
    requireDatabase(user.id, req.params.id);
    const row = find(req.params.id);
    return { form: row ? info(app, row) : null, available: getInstanceSettings(db).databaseForms };
  });

  // Makes the form (its first questions: the database's columns), or changes it; fields left out keep their value.
  app.put<{ Params: { id: string } }>("/databases/:id/form", async (req) => {
    const user = requireUser(req);
    const { page } = requireDatabase(user.id, req.params.id);
    if (!getInstanceSettings(db).databaseForms) throw new HttpError(403, "forms_disabled", t("dbForm.disabled"));
    const { config, accepting, ...protectionInput } = parseBody(databaseFormInput, req.body);
    const protection = await protectionUpdate(protectionInput);
    const target = { type: "form" as const, id: page.id, label: page.title };
    const existing = find(page.id);
    if (!existing) {
      const row = db
        .insert(databaseForms)
        .values({
          databaseId: page.id,
          token: randomBytes(18).toString("base64url"),
          config: config ?? defaultFormConfig(listProperties(db, page.id)),
          accepting: accepting ?? true,
          userId: user.id,
          ...protection,
        })
        .returning()
        .get();
      audit(db, req, { action: "database.form_created", target, details: { password: !!row.passwordHash, expiresAt: row.expiresAt?.toISOString() ?? null } });
      return { form: info(app, row) };
    }
    const changes = { ...(config ? { config } : {}), ...(accepting !== undefined ? { accepting } : {}), ...protection };
    if (!Object.keys(changes).length) return { form: info(app, existing) };
    const row = db
      .update(databaseForms)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(databaseForms.databaseId, page.id))
      .returning()
      .get();
    // Questions and texts change often: only what touches who may answer goes to the activity log.
    if (accepting !== undefined || Object.keys(protection).length) {
      audit(db, req, {
        action: "database.form_changed",
        target,
        details: { accepting: row.accepting, password: !!row.passwordHash, expiresAt: row.expiresAt?.toISOString() ?? null },
      });
    }
    return { form: info(app, row) };
  });

  // Removes the form: its link stops working; the rows it made stay.
  app.delete<{ Params: { id: string } }>("/databases/:id/form", async (req) => {
    const user = requireUser(req);
    const { page } = requireDatabase(user.id, req.params.id);
    const removed = db.delete(databaseForms).where(eq(databaseForms.databaseId, page.id)).run().changes;
    if (removed) audit(db, req, { action: "database.form_removed", target: { type: "form" as const, id: page.id, label: page.title } });
    return { ok: true };
  });

  // The forms of the server, for "Administration › Forms".
  app.get("/admin/database-forms", async (req) => {
    requireAdmin(req);
    const rows = db
      .select({ form: databaseForms, title: pages.title, icon: pages.icon, author: users.name })
      .from(databaseForms)
      .innerJoin(pages, eq(pages.id, databaseForms.databaseId))
      .innerJoin(users, eq(users.id, databaseForms.userId))
      .where(isNull(pages.deletedAt))
      .orderBy(asc(pages.title))
      .all();
    const forms: AdminDatabaseForm[] = rows.map(({ form, title, icon, author }) => ({
      databaseId: form.databaseId,
      title: configOf(form).title || title,
      icon,
      url: formUrl(app, form.token),
      author,
      accepting: form.accepting,
      responses: form.responses,
      hasPassword: !!form.passwordHash,
      expired: isExpired(form),
    }));
    return { forms };
  });
};

/** Database forms, reached by their link without an account. */
export const publicDatabaseFormRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  const find = (token: string) => {
    if (!getInstanceSettings(db).databaseForms) throw notFound();
    const row = db.select().from(databaseForms).where(eq(databaseForms.token, token)).get();
    if (!row || isTrashed(getChain(db, row.databaseId))) throw notFound();
    return row;
  };

  const attempts = unlockLimiter();

  app.post<{ Params: { token: string } }>("/:token/unlock", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const row = find(req.params.token);
    const { password } = parseBody(publicLinkUnlockInput, req.body);
    if (isExpired(row)) return requireOpen(app, req, reply, "database_form", row);
    if (!row.passwordHash) return { ok: true };
    if (!attempts(row.token)) throw tooManyAttempts();
    if (!(await verifyPassword(row.passwordHash, password))) throw new HttpError(403, "bad_password", t("public.badPassword"));
    setUnlockCookie(app, reply, "database_form", row);
    return { ok: true };
  });

  const resolve = (req: FastifyRequest<{ Params: { token: string } }>, reply: FastifyReply) => {
    const row = find(req.params.token);
    requireOpen(app, req, reply, "database_form", row);
    const database = db.select({ title: pages.title, icon: pages.icon, kind: pages.kind }).from(pages).where(eq(pages.id, row.databaseId)).get();
    const author = db.select().from(users).where(eq(users.id, row.userId)).get();
    if (!database || database.kind !== "database" || !author || author.disabled) throw notFound();
    return { row, database, author, config: configOf(row), properties: listProperties(db, row.databaseId) };
  };

  app.get<{ Params: { token: string } }>("/:token", async (req, reply) => {
    const { row, database, config, properties } = resolve(req, reply);
    const form: PublicDatabaseForm = {
      title: config.title || database.title,
      description: config.description,
      icon: database.icon,
      submitLabel: config.submitLabel,
      questions: usableQuestions(config, properties).map(({ question, property }) => publicQuestion(question, property)),
      accepting: row.accepting,
    };
    return form;
  });

  app.post<{ Params: { token: string } }>("/:token", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { row, config, properties, author } = resolve(req, reply);
    if (!row.accepting) throw new HttpError(410, "form_closed", t("dbForm.closed"));
    const input = parseBody(submitDatabaseFormInput, req.body);
    const done: SubmitDatabaseFormResult = {
      ok: true,
      title: config.thanks.title,
      message: config.thanks.message,
      again: config.thanks.again,
      redirect: config.thanks.redirectUrl || null,
    };
    // A robot filled the field people don't see: thanked, and nothing is written.
    if (input.website?.trim()) return done;
    const values = answersToValues(config, properties, input.answers);
    const titleProp = properties.find((p) => p.type === "title");
    const body: { values: Record<string, CellValue>; title?: string } = { values };
    // Named in the language of the team that reads the database: its author's.
    const locale = isLocale(author.locale) ? author.locale : requestLocale(req);
    if (!titleProp || !isAnswered(values[titleProp.id])) body.title = withLocale(locale, () => t("dbForm.rowTitle", { date: input.now.replace("T", " ") }));
    // The row is added as the form's author, with the same checks as their own requests.
    const res = await app.inject({
      method: "POST",
      url: `/api/databases/${row.databaseId}/rows`,
      headers: { ...actingAs(author, req.headers["accept-language"]).headers, "content-type": "application/json" },
      payload: JSON.stringify(body),
    });
    if (res.statusCode >= 400) {
      const json = res.body ? (JSON.parse(res.body) as { error?: string; message?: string }) : {};
      // The author no longer edits the database: the form can't take answers any more.
      if (res.statusCode === 403 || res.statusCode === 404) throw new HttpError(410, "form_closed", t("dbForm.closed"));
      throw new HttpError(res.statusCode, json.error ?? "answer_failed", json.message ?? t("dbForm.failed"));
    }
    db.update(databaseForms)
      .set({ responses: sql`${databaseForms.responses} + 1` })
      .where(and(eq(databaseForms.databaseId, row.databaseId), eq(databaseForms.token, row.token)))
      .run();
    return done;
  });
};
