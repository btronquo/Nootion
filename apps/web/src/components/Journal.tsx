import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { dayString, intlLocale, journalTitle, shiftJournalDate, t, type Journal, type PageDetail, type PageSummary } from "@nootion/shared";
import { api } from "../lib/api";
import { useRefreshPages } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { Popover } from "../database/Popover";
import { weekStart } from "../database/Calendar";
import { isMac } from "./QuickCapture";
import { useSession } from "../lib/session";

/** Today on this device: the day people see, whatever the server's time zone. */
export const today = () => dayString(new Date());

export const journalShortcutLabel = () => (isMac() ? "⌃⌥J" : "Ctrl Alt J");

/** Opens today's note with Ctrl+Alt+J (Control+Option+J on a Mac, as ⌘⌥J opens the browser's console there). */
export function useJournalShortcut(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && e.code === "KeyJ") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

/** Whether "Today's note" shows for this account (off until turned on), and a way to turn it on or off. */
export function useDailyNotes() {
  const { user, refresh } = useSession();
  const enabled = !!user?.dailyNotes && user.role !== "guest";
  const setEnabled = useCallback(
    async (on: boolean) => {
      await api("/auth/me", { method: "PATCH", body: { dailyNotes: on } });
      await refresh();
    },
    [refresh],
  );
  return { enabled, setEnabled };
}

/** Goes to the note of a day (today by default), made on the spot if it doesn't exist yet. */
export function useOpenDailyNote() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const refresh = useRefreshPages();
  return useCallback(
    async (date: string = today()) => {
      try {
        const { page, created } = await api<{ page: PageSummary; created: boolean }>("/journal/day", { method: "POST", body: { date } });
        if (created) await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["journal"] })]);
        navigate(`/page/${page.id}`);
      } catch (e) {
        alert(t("journal.failed", { error: e instanceof Error ? e.message : String(e) }));
      }
    },
    [navigate, qc, refresh],
  );
}

const useJournal = (from: string, to: string) =>
  useQuery({
    queryKey: ["journal", from, to],
    queryFn: () => api<Journal>(`/journal?from=${from}&to=${to}`),
    staleTime: 0,
  });

const buttonClass =
  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-400 dark:hover:bg-neutral-800";

/**
 * Above the title of a daily note (and of the journal itself): the previous and next notes, today's, and a calendar
 * to go to any day.
 */
export function JournalBar({ page }: { page: PageDetail }) {
  const open = useOpenDailyNote();
  const navigate = useNavigate();
  const date = page.journalDate ?? today();
  // The nearest notes on each side of this one; for the journal itself, the whole of time around today.
  const near = useJournal(page.journalDate ?? "1900-01-01", page.journalDate ?? "2999-12-31");
  const [calendar, setCalendar] = useState<HTMLElement | null>(null);
  const isToday = page.journalDate === today();
  const before = page.journalDate ? near.data?.before : null;
  const after = page.journalDate ? near.data?.after : null;

  return (
    <nav className="mb-2 flex flex-wrap items-center gap-1" aria-label={t("journal.title")} data-journal-bar>
      {page.journalDate && (
        <button
          type="button"
          className={buttonClass}
          disabled={!before}
          onClick={() => before && navigate(`/page/${before.pageId}`)}
          title={before ? pageTitle(before.title) : undefined}
          aria-label={t("journal.previous")}
          data-journal-previous
        >
          <ChevronLeft size={14} /> <span className="hidden sm:inline">{t("journal.previous")}</span>
        </button>
      )}
      <button
        type="button"
        className={buttonClass}
        aria-expanded={!!calendar}
        onClick={(e) => setCalendar(calendar ? null : e.currentTarget)}
        data-journal-calendar-button
      >
        <CalendarDays size={14} /> {t("journal.calendar")}
      </button>
      {!isToday && (
        <button type="button" className={buttonClass} onClick={() => void open()} data-journal-today>
          {t("journal.todayButton")}
        </button>
      )}
      {page.journalDate && (
        <button
          type="button"
          className={buttonClass}
          disabled={!after}
          onClick={() => after && navigate(`/page/${after.pageId}`)}
          title={after ? pageTitle(after.title) : undefined}
          aria-label={t("journal.next")}
          data-journal-next
        >
          <span className="hidden sm:inline">{t("journal.next")}</span> <ChevronRight size={14} />
        </button>
      )}
      {calendar && (
        <Popover anchor={calendar} onClose={() => setCalendar(null)} width={292}>
          <JournalCalendar
            selected={date}
            onPick={(d) => {
              setCalendar(null);
              void open(d);
            }}
          />
        </Popover>
      )}
    </nav>
  );
}

/** A month of days, those with a note marked; a click opens (or makes) the note of that day. */
function JournalCalendar({ selected, onPick }: { selected: string; onPick: (date: string) => void }) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y!, m!, 0).getDate();
  const last = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const journal = useJournal(first, last);
  const written = useMemo(() => new Map((journal.data?.days ?? []).map((d) => [d.date, d])), [journal.data]);
  const locale = intlLocale();
  const startDay = weekStart();
  const offset = (new Date(y!, m! - 1, 1).getDay() - startDay + 7) % 7;
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(new Date(2024, 0, 7 + ((startDay + i) % 7))),
  );
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(y!, m! - 1, 1));
  const now = today();
  const shiftMonth = (n: number) => setMonth(shiftJournalDate(`${month}-15`, n * 30).slice(0, 7));

  return (
    <div className="p-2 text-sm" data-journal-calendar>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={buttonClass} onClick={() => shiftMonth(-1)} aria-label={t("journal.prevMonth")}>
          <ChevronLeft size={14} />
        </button>
        <span className="font-medium first-letter:uppercase">{monthLabel}</span>
        <button type="button" className={buttonClass} onClick={() => shiftMonth(1)} aria-label={t("journal.nextMonth")}>
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {weekdays.map((w, i) => (
          <span key={i} className="py-1 text-[11px] text-neutral-400">
            {w}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, "0")}`;
          const note = written.get(d);
          const label = journalTitle(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              aria-label={note ? t("journal.withNote", { date: label }) : label}
              aria-current={d === selected ? "date" : undefined}
              className={`relative flex h-8 items-center justify-center rounded-md text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                d === selected
                  ? "bg-neutral-900 font-semibold text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                  : d === now
                    ? "font-semibold text-blue-600 dark:text-blue-400"
                    : ""
              }`}
              data-journal-day={d}
              data-has-note={note ? "" : undefined}
            >
              {i + 1}
              {note && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${d === selected ? "bg-white dark:bg-neutral-900" : "bg-blue-500"}`} />}
            </button>
          );
        })}
      </div>
      <JournalTemplateChoice templateId={journal.data?.templateId ?? null} />
    </div>
  );
}

/** Which page template new notes are a copy of. */
function JournalTemplateChoice({ templateId }: { templateId: string | null }) {
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["page-templates"], queryFn: async () => (await api<{ pages: PageSummary[] }>("/pages/templates")).pages });
  async function choose(id: string) {
    await api("/journal/settings", { method: "PUT", body: { templateId: id || null } });
    await qc.invalidateQueries({ queryKey: ["journal"] });
  }
  return (
    <label className="mt-3 block border-t border-neutral-200 pt-2 text-xs text-neutral-500 dark:border-neutral-800" title={t("journal.templateHelp")}>
      {t("journal.template")}
      <select
        value={templateId ?? ""}
        onChange={(e) => void choose(e.target.value)}
        className="mt-1 block w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
        data-journal-template
      >
        <option value="">{t("journal.noTemplate")}</option>
        {(templates.data ?? []).map((tpl) => (
          <option key={tpl.id} value={tpl.id}>
            {pageTitle(tpl.title)}
          </option>
        ))}
      </select>
    </label>
  );
}
