import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { t, visibleQuestions, type PublicFormQuestion } from "@nootion/shared";
import { Button, ErrorText, Select } from "../components/ui";

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

/** Choices shown as buttons to tick up to this many; a list to open beyond. */
const RADIO_MAX = 6;

/**
 * The questions of a database's form, as people fill them in: a question with a condition shows up only once the
 * earlier answer it depends on says so. Answers of questions hidden again are not sent.
 */
export function FormQuestions({
  questions,
  submitLabel,
  busy = false,
  error,
  onSubmit,
  disabled = false,
}: {
  questions: PublicFormQuestion[];
  submitLabel: string;
  busy?: boolean;
  error?: unknown;
  /** The answers of the questions asked, and the hidden field robots fill in. */
  onSubmit?: (answers: Record<string, unknown>, website: string) => void;
  /** A preview: nothing can be sent. */
  disabled?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [website, setWebsite] = useState("");
  const set = (id: string, value: unknown) => setAnswers((a) => ({ ...a, [id]: value }));
  const shown = visibleQuestions(questions, answers);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (disabled || !onSubmit) return;
    onSubmit(Object.fromEntries(shown.filter((q) => answers[q.id] !== undefined).map((q) => [q.id, answers[q.id]])), website);
  };

  return (
    <form onSubmit={submit} className="space-y-5" data-database-form>
      {shown.map((q) => (
        <div key={q.id} className="nt-unfold" data-form-question={q.id}>
          <QuestionInput question={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} />
        </div>
      ))}
      {/* Left empty by people, who don't see it; robots fill every field in. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-px w-px opacity-0"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
      />
      <ErrorText error={error} />
      <div className="flex justify-end pt-1">
        <Button type="submit" disabled={busy || disabled} data-form-send>
          {busy && <Loader2 size={14} className="animate-spin" />} {submitLabel || t("dbForm.send")}
        </Button>
      </div>
    </form>
  );
}

function QuestionInput({ question: q, value, onChange }: { question: PublicFormQuestion; value: unknown; onChange: (v: unknown) => void }) {
  const text = typeof value === "string" ? value : "";
  const heading = (
    <>
      <span className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
        {q.label}
        {q.required && <span className="text-red-500"> *</span>}
      </span>
      {q.help && <span className="mt-0.5 block text-xs text-neutral-500">{q.help}</span>}
    </>
  );
  const options = q.options ?? [];

  switch (q.type) {
    case "checkbox":
      return (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-600" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <span>{heading}</span>
        </label>
      );
    case "multi_select": {
      const picked = Array.isArray(value) ? (value as string[]) : [];
      return (
        <fieldset>
          <legend className="mb-1.5">{heading}</legend>
          <div className="space-y-1">
            {options.map((o) => (
              <label key={o.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-blue-600"
                  checked={picked.includes(o.id)}
                  onChange={(e) => onChange(e.target.checked ? [...picked, o.id] : picked.filter((id) => id !== o.id))}
                />
                {o.name}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    case "select":
    case "status":
      if (options.length <= RADIO_MAX) {
        return (
          <fieldset>
            <legend className="mb-1.5">{heading}</legend>
            <div className="space-y-1">
              {options.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={q.id}
                    className="h-4 w-4 accent-blue-600"
                    checked={value === o.id}
                    required={q.required}
                    onChange={() => onChange(o.id)}
                  />
                  {o.name}
                </label>
              ))}
            </div>
          </fieldset>
        );
      }
      return (
        <label className="block">
          {heading}
          <Select className="mt-1.5 w-full py-2" value={text} required={q.required} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">{t("dbForm.choose")}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </label>
      );
    case "text":
      return (
        <label className="block">
          {heading}
          <textarea
            className={`${inputClass} mt-1.5`}
            rows={4}
            value={text}
            required={q.required}
            maxLength={20000}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      );
    default: {
      const type =
        q.type === "date"
          ? q.includeTime
            ? "datetime-local"
            : "date"
          : q.type === "email"
            ? "email"
            : q.type === "url"
              ? "url"
              : q.type === "phone"
                ? "tel"
                : "text";
      const numeric = q.type === "number" || q.type === "currency" || q.type === "percent";
      return (
        <label className="block">
          {heading}
          <input
            className={`${inputClass} mt-1.5`}
            type={type}
            inputMode={numeric ? "decimal" : undefined}
            value={text}
            required={q.required}
            maxLength={q.type === "title" ? 500 : 2000}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      );
    }
  }
}
