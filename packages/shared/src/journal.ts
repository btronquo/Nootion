import { z } from "zod";
import { dateFromString } from "./dates.js";
import { currentLocale, intlLocale, t, type Locale } from "./i18n/index.js";

/** "YYYY-MM-DD": a day of the calendar, as the person's device sees it (the server doesn't know their time zone). */
export const journalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) => {
      const [y, m, day] = d.split("-").map(Number);
      const date = new Date(Date.UTC(y!, m! - 1, day!));
      return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === day && y! >= 1900 && y! <= 2999;
    },
    { error: () => t("journal.badDate") },
  );

/** Opens the note of a day, made on the spot if it doesn't exist yet. */
export const journalDayInput = z.object({ date: journalDate });
export type JournalDayInput = z.infer<typeof journalDayInput>;

/** The days whose note is wanted, from `from` to `to` included (a month on the calendar, a few weeks around it). */
export const journalRangeQuery = z.object({ from: journalDate, to: journalDate });

/** The template every new daily note starts from, or null for an empty page. */
export const journalSettingsInput = z.object({ templateId: z.string().min(1).nullable() });
export type JournalSettingsInput = z.infer<typeof journalSettingsInput>;

export interface JournalDay {
  date: string;
  pageId: string;
  title: string;
}

export interface Journal {
  /** The "Journal" page of the personal space, parent of every daily note. */
  pageId: string;
  /** The template new daily notes start from, if it still exists and can be read. */
  templateId: string | null;
  /** The notes of the days asked for, in date order. */
  days: JournalDay[];
  /** The days just before and after the range that have a note, for the "previous" and "next" buttons. */
  before: JournalDay | null;
  after: JournalDay | null;
}

/** "Thursday, December 11, 2026": the title a daily note gets, in the person's language. */
export function journalTitle(date: string, locale: Locale = currentLocale()): string {
  const text = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(dateFromString(date));
  return text.charAt(0).toLocaleUpperCase(intlLocale(locale)) + text.slice(1);
}

/** The day `n` days after `date` (before, when negative). */
export function shiftJournalDate(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + n));
  return next.toISOString().slice(0, 10);
}
