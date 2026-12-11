import { z } from "zod";
import type { DatabaseProperty, PropertyType, SelectOption } from "./databases.js";
import { publicLinkProtectionInput } from "./pages.js";

/**
 * Public forms of databases: a page anyone with the link fills in, each answer becoming a new row of the database.
 * Questions are the database's columns; one may be asked only when an earlier answer says so, and a thank-you page
 * (or another address) follows the sending.
 */

/** Columns a form can ask about. People, files and relations would show the team's data to strangers. */
export const FORM_QUESTION_TYPES: readonly PropertyType[] = [
  "title",
  "text",
  "number",
  "currency",
  "percent",
  "date",
  "select",
  "multi_select",
  "status",
  "checkbox",
  "url",
  "email",
  "phone",
];
export const canAskAbout = (type: PropertyType) => FORM_QUESTION_TYPES.includes(type);

/** How a condition compares an earlier answer: equal to a value, different from it, given, or left empty. */
export const FORM_CONDITION_OPS = ["is", "is_not", "filled", "empty"] as const;
export type FormConditionOp = (typeof FORM_CONDITION_OPS)[number];

export const formConditionSchema = z.object({
  /** The earlier question (its column) whose answer decides. */
  propertyId: z.string().min(1).max(64),
  op: z.enum(FORM_CONDITION_OPS),
  /** is / is_not: an option id, "true" / "false" for a checkbox, or the text to match (case ignored). */
  value: z.string().max(500).default(""),
});
export type FormCondition = z.infer<typeof formConditionSchema>;

export const formQuestionSchema = z.object({
  /** The column the answer is written to. */
  propertyId: z.string().min(1).max(64),
  /** The question as shown; empty: the column's name. */
  label: z.string().trim().max(200).default(""),
  /** A line of help under the question. */
  help: z.string().trim().max(500).default(""),
  required: z.boolean().default(false),
  /** Asked only when this is true of an earlier answer; null: always asked. */
  condition: formConditionSchema.nullable().default(null),
});
export type FormQuestion = z.infer<typeof formQuestionSchema>;

const thanksSchema = z.object({
  /** The thank-you page's title and text; empty: a plain "Thank you". */
  title: z.string().trim().max(200).default(""),
  message: z.string().trim().max(2000).default(""),
  /** Offers to send another answer. */
  again: z.boolean().default(true),
  /** Instead of the thank-you page, the visitor is sent to this address (http or https). */
  redirectUrl: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v))
    .default(""),
});

export const databaseFormConfigSchema = z.object({
  /** Empty: the database's name. */
  title: z.string().trim().max(200).default(""),
  description: z.string().trim().max(2000).default(""),
  questions: z.array(formQuestionSchema).max(50).default([]),
  /** The send button's text; empty: "Send". */
  submitLabel: z.string().trim().max(60).default(""),
  thanks: thanksSchema.prefault({}),
});
export type DatabaseFormConfig = z.infer<typeof databaseFormConfigSchema>;
export type DatabaseFormConfigInput = z.input<typeof databaseFormConfigSchema>;

/** Makes the form, or changes it; fields left out keep their value. */
export const databaseFormInput = publicLinkProtectionInput.extend({
  config: databaseFormConfigSchema.optional(),
  /** Off: the link still opens, saying the form no longer takes answers. */
  accepting: z.boolean().optional(),
});
export type DatabaseFormInput = z.infer<typeof databaseFormInput>;

/** The form as its database's editors see it. */
export interface DatabaseFormInfo {
  token: string;
  url: string;
  config: DatabaseFormConfig;
  accepting: boolean;
  /** Answers received so far. */
  responses: number;
  hasPassword: boolean;
  expiresAt: string | null;
  expired: boolean;
}

/** A question as the visitor gets it: what the column needs to be answered, and nothing else of the database. */
export interface PublicFormQuestion {
  id: string;
  type: PropertyType;
  label: string;
  help: string;
  required: boolean;
  condition: FormCondition | null;
  /** select / multi_select / status: the choices. */
  options?: Pick<SelectOption, "id" | "name" | "color">[];
  /** date: with a time. */
  includeTime?: boolean;
}

export interface PublicDatabaseForm {
  title: string;
  description: string;
  icon: string | null;
  submitLabel: string;
  questions: PublicFormQuestion[];
  /** False: the form is shown closed. */
  accepting: boolean;
}

/** A form as administrators see it in "Administration › Forms". */
export interface AdminDatabaseForm {
  databaseId: string;
  title: string;
  icon: string | null;
  url: string;
  /** Who made it: rows are added in their name. */
  author: string;
  accepting: boolean;
  responses: number;
  hasPassword: boolean;
  expired: boolean;
}

export const submitDatabaseFormInput = z.object({
  /** Answers by question (column) id. */
  answers: z.record(z.string(), z.unknown()).default({}),
  /** The visitor's local date and time, for the row's title when no question gives it. */
  now: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  /** Hidden from people; robots filling every field get a "thank you" and no row. */
  website: z.string().max(500).optional(),
});

export interface SubmitDatabaseFormResult {
  ok: true;
  title: string;
  message: string;
  again: boolean;
  /** Where to send the visitor instead of the thank-you page. */
  redirect: string | null;
}

/** Whether an answer counts as given. */
export function isAnswered(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** Whether a condition holds for the answer given to its question (an unasked question counts as empty). */
export function conditionHolds(condition: FormCondition, answer: unknown): boolean {
  const given = isAnswered(answer);
  switch (condition.op) {
    case "filled":
      return given;
    case "empty":
      return !given;
    case "is":
    case "is_not": {
      const want = condition.value.trim().toLowerCase();
      let match: boolean;
      if (typeof answer === "boolean" || answer === undefined || answer === null) match = String(answer === true) === want;
      else if (Array.isArray(answer)) match = answer.some((v) => String(v).toLowerCase() === want);
      else match = String(answer).trim().toLowerCase() === want;
      return condition.op === "is" ? match : !match;
    }
  }
}

/**
 * The questions asked, given the answers so far: in order, each one whose condition holds on an earlier asked
 * question. A condition on a later or unknown question never holds, so such a question is never asked.
 */
export function visibleQuestions<Q extends { propertyId?: string; id?: string; condition: FormCondition | null }>(
  questions: Q[],
  answers: Record<string, unknown>,
): Q[] {
  const asked = new Set<string>();
  const out: Q[] = [];
  for (const q of questions) {
    const id = (q.id ?? q.propertyId)!;
    const c = q.condition;
    if (c && !asked.has(c.propertyId)) {
      // The question it depends on wasn't asked: only "is empty" can hold.
      if (c.op !== "empty") continue;
    } else if (c && !conditionHolds(c, answers[c.propertyId])) continue;
    asked.add(id);
    out.push(q);
  }
  return out;
}

/** The form's questions on columns that still exist and can be asked, in the form's order. */
export function usableQuestions(config: DatabaseFormConfig, properties: DatabaseProperty[]): { question: FormQuestion; property: DatabaseProperty }[] {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const out: { question: FormQuestion; property: DatabaseProperty }[] = [];
  for (const question of config.questions) {
    const property = byId.get(question.propertyId);
    if (!property || !canAskAbout(property.type) || seen.has(property.id)) continue;
    seen.add(property.id);
    out.push({ question, property });
  }
  return out;
}

/** A first form for a database: a question per column that can be asked, the title first. */
export function defaultFormConfig(properties: DatabaseProperty[]): DatabaseFormConfig {
  const asked = [...properties].filter((p) => canAskAbout(p.type)).sort((a, b) => (a.type === "title" ? -1 : b.type === "title" ? 1 : a.position - b.position));
  return databaseFormConfigSchema.parse({
    questions: asked.slice(0, 20).map((p) => ({ propertyId: p.id, required: p.type === "title" })),
  });
}
