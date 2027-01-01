import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, ExternalLink, Eye, Plus, X } from "lucide-react";
import {
  canAskAbout,
  FORM_CONDITION_OPS,
  t,
  usableQuestions,
  type DatabaseData,
  type DatabaseFormConfig,
  type DatabaseFormInfo,
  type DatabaseProperty,
  type FormCondition,
  type FormConditionOp,
  type FormQuestion,
  type MessageKey,
  type PublicFormQuestion,
  type PublicLinkProtectionInput,
} from "@nootion/shared";
import { api } from "../lib/api";
import { copyText } from "../lib/browser";
import { Button, ErrorText, Modal, Select } from "../components/ui";
import { LinkProtection } from "../components/LinkProtection";
import { PropertyIcon } from "./icons";
import { FormQuestions } from "./FormQuestions";
import { askConfirm } from "../lib/confirm";

const formKey = (databaseId: string) => ["database-form-settings", databaseId] as const;

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800";
const sectionTitle = "mb-2 text-sm font-semibold";

/** Questions as the visitor will get them, for the preview. */
function previewQuestions(config: DatabaseFormConfig, properties: DatabaseProperty[]): PublicFormQuestion[] {
  return usableQuestions(config, properties).map(({ question, property }) => ({
    id: property.id,
    type: property.type,
    label: question.label || property.name,
    help: question.help,
    required: question.required,
    condition: question.condition,
    options: property.config.options,
    includeTime: property.config.includeTime,
  }));
}

/** The database's public form: its link, who may open it, its questions and its thank-you page. */
export function FormDialog({ data, onClose }: { data: DatabaseData; onClose: () => void }) {
  const qc = useQueryClient();
  const key = formKey(data.id);
  const query = useQuery({
    queryKey: key,
    queryFn: () => api<{ form: DatabaseFormInfo | null; available: boolean }>(`/databases/${data.id}/form`),
  });
  const form = query.data?.form ?? null;
  const [draft, setDraft] = useState<DatabaseFormConfig | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);

  // The draft starts from the saved form, and again when another one is loaded.
  useEffect(() => {
    if (form) setDraft(form.config);
  }, [form?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = async (body: Record<string, unknown>) => {
    setError(null);
    try {
      const res = await api<{ form: DatabaseFormInfo }>(`/databases/${data.id}/form`, { method: "PUT", body });
      qc.setQueryData(key, { form: res.form, available: true });
      return res.form;
    } catch (err) {
      setError(err);
      throw err;
    }
  };
  const protect = (input: PublicLinkProtectionInput) => put(input);

  const dirty = !!form && !!draft && JSON.stringify(draft) !== JSON.stringify(form.config);
  const save = async () => {
    if (!draft) return;
    try {
      const next = await put({ config: draft });
      setDraft(next.config);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      /* shown by ErrorText */
    }
  };
  const remove = async () => {
    if (!(await askConfirm(t("dbForm.confirmRemove"), { danger: true }))) return;
    await api(`/databases/${data.id}/form`, { method: "DELETE" });
    setDraft(null);
    qc.setQueryData(key, { form: null, available: query.data?.available ?? true });
  };

  const title = t("dbForm.dialogTitle");
  if (!query.data)
    return (
      <Modal title={title} onClose={onClose} wide>
        {query.isError ? <ErrorText error={query.error} /> : t("common.loading")}
      </Modal>
    );

  if (!form || !draft) {
    return (
      <Modal title={title} onClose={onClose} wide>
        <div className="space-y-3 text-sm" data-database-form-empty>
          <p className="text-neutral-600 dark:text-neutral-400">{t("dbForm.intro")}</p>
          {query.data.available ? (
            <Button onClick={() => void put({}).catch(() => undefined)} data-database-form-create>
              {t("dbForm.create")}
            </Button>
          ) : (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">{t("dbForm.unavailable")}</p>
          )}
          <ErrorText error={error} />
        </div>
      </Modal>
    );
  }

  const update = (patch: Partial<DatabaseFormConfig>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setQuestion = (i: number, patch: Partial<FormQuestion>) => update({ questions: draft.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const move = (i: number, by: -1 | 1) => {
    const list = [...draft.questions];
    const [q] = list.splice(i, 1);
    list.splice(i + by, 0, q!);
    // A condition only looks back: one that now points at a later question is dropped.
    const seen = new Set<string>();
    update({
      questions: list.map((item) => {
        const kept = !item.condition || seen.has(item.condition.propertyId) ? item : { ...item, condition: null };
        seen.add(item.propertyId);
        return kept;
      }),
    });
  };
  const removeQuestion = (i: number) => {
    const gone = draft.questions[i]!.propertyId;
    update({ questions: draft.questions.filter((_, j) => j !== i).map((q) => (q.condition?.propertyId === gone ? { ...q, condition: null } : q)) });
  };
  const byId = new Map(data.properties.map((p) => [p.id, p]));
  const asked = new Set(draft.questions.map((q) => q.propertyId));
  const addable = data.properties.filter((p) => canAskAbout(p.type) && !asked.has(p.id));
  const questions = draft.questions.filter((q) => byId.has(q.propertyId) && canAskAbout(byId.get(q.propertyId)!.type));
  const embed = `<iframe src="${form.url}" width="100%" height="800" style="border:0" title="${(draft.title || data.title).replace(/"/g, "&quot;")}"></iframe>`;

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="-mr-2 max-h-[70vh] space-y-5 overflow-y-auto pr-2 text-sm" data-database-form-editor>
        {!query.data.available && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">{t("dbForm.unavailable")}</p>
        )}

        <section className="space-y-2 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/50">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{t("dbForm.link")}</span>
            <span className="text-xs text-neutral-500" data-form-responses>
              {t("dbForm.responses", { count: form.responses })}
            </span>
          </div>
          <div className={`flex flex-wrap items-center gap-2 ${form.expired || !form.accepting ? "opacity-60" : ""}`}>
            <input
              readOnly
              value={form.url}
              onFocus={(e) => e.target.select()}
              className={`${inputClass} min-w-0 flex-1 font-mono text-xs`}
              data-database-form-url
            />
            <Button type="button" variant="ghost" onClick={() => void copyText(form.url)}>
              {t("tokens.copy")}
            </Button>
            <a
              href={form.url}
              target="_blank"
              rel="noreferrer"
              title={t("dbForm.open")}
              className="rounded p-1.5 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-700"
            >
              <ExternalLink size={16} />
            </a>
          </div>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              role="switch"
              className="mt-0.5 h-4 w-4 accent-blue-600"
              checked={form.accepting}
              onChange={(e) => void put({ accepting: e.target.checked }).catch(() => undefined)}
              data-form-accepting
            />
            <span>
              <span className="block">{t("dbForm.accepting")}</span>
              <span className="block text-xs text-neutral-500">{t("dbForm.acceptingHelp")}</span>
            </span>
          </label>
          <LinkProtection value={form} onChange={protect} />
        </section>

        <section className="space-y-2">
          <h3 className={sectionTitle}>{t("dbForm.settings")}</h3>
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-500">{t("dbForm.title")}</span>
            <input
              className={inputClass}
              value={draft.title}
              placeholder={data.title}
              maxLength={200}
              onChange={(e) => update({ title: e.target.value })}
              data-form-title-input
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-500">{t("dbForm.description")}</span>
            <textarea className={inputClass} rows={2} value={draft.description} maxLength={2000} onChange={(e) => update({ description: e.target.value })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-500">{t("dbForm.submitLabel")}</span>
            <input
              className={inputClass}
              value={draft.submitLabel}
              placeholder={t("dbForm.send")}
              maxLength={60}
              onChange={(e) => update({ submitLabel: e.target.value })}
            />
          </label>
        </section>

        <section>
          <h3 className={sectionTitle}>{t("dbForm.questions")}</h3>
          <p className="mb-2 text-xs text-neutral-500">{t("dbForm.questionsHint")}</p>
          {!questions.length && <p className="mb-2 text-amber-700 dark:text-amber-400">{t("dbForm.noQuestions")}</p>}
          <ol className="space-y-2" data-form-questions>
            {draft.questions.map((q, i) => {
              const prop = byId.get(q.propertyId);
              if (!prop || !canAskAbout(prop.type)) return null;
              const earlier = draft.questions
                .slice(0, i)
                .map((e) => byId.get(e.propertyId))
                .filter((p): p is DatabaseProperty => !!p && canAskAbout(p.type));
              return (
                <li
                  key={q.propertyId}
                  className="space-y-2 rounded-lg border border-neutral-200 p-2.5 dark:border-neutral-800"
                  data-form-question-editor={q.propertyId}
                >
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                    <PropertyIcon type={prop.type} currency={prop.config.currency} size={13} />
                    <span className="min-w-0 flex-1 truncate">{prop.name}</span>
                    <button
                      type="button"
                      className="rounded p-1 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
                      disabled={i === 0}
                      title={t("dbForm.moveUp")}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="rounded p-1 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
                      disabled={i === draft.questions.length - 1}
                      title={t("dbForm.moveDown")}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      title={t("dbForm.removeQuestion")}
                      onClick={() => removeQuestion(i)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <input
                    className={inputClass}
                    value={q.label}
                    placeholder={prop.name}
                    aria-label={t("dbForm.questionLabel")}
                    maxLength={200}
                    onChange={(e) => setQuestion(i, { label: e.target.value })}
                  />
                  <input
                    className={`${inputClass} text-xs`}
                    value={q.help}
                    placeholder={t("dbForm.help")}
                    maxLength={500}
                    onChange={(e) => setQuestion(i, { help: e.target.value })}
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-blue-600"
                        checked={q.required}
                        onChange={(e) => setQuestion(i, { required: e.target.checked })}
                      />
                      {t("dbForm.required")}
                    </label>
                    {earlier.length > 0 && (
                      <ConditionEditor condition={q.condition} earlier={earlier} onChange={(condition) => setQuestion(i, { condition })} />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {addable.length > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <Plus size={14} className="text-neutral-400" />
              <Select
                value=""
                onChange={(e) =>
                  e.target.value &&
                  update({ questions: [...draft.questions, { propertyId: e.target.value, label: "", help: "", required: false, condition: null }] })
                }
                data-form-add-question
              >
                <option value="">{t("dbForm.addQuestion")}</option>
                {addable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h3 className={sectionTitle}>{t("dbForm.thanks")}</h3>
          <input
            className={inputClass}
            value={draft.thanks.title}
            placeholder={t("dbForm.thanksDefault")}
            maxLength={200}
            onChange={(e) => update({ thanks: { ...draft.thanks, title: e.target.value } })}
          />
          <textarea
            className={inputClass}
            rows={2}
            value={draft.thanks.message}
            placeholder={t("dbForm.thanksMessage")}
            maxLength={2000}
            onChange={(e) => update({ thanks: { ...draft.thanks, message: e.target.value } })}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-blue-600"
              checked={draft.thanks.again}
              onChange={(e) => update({ thanks: { ...draft.thanks, again: e.target.checked } })}
            />
            {t("dbForm.thanksAgain")}
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-500">{t("dbForm.redirect")}</span>
            <input
              className={inputClass}
              type="url"
              value={draft.thanks.redirectUrl}
              placeholder="https://"
              maxLength={2000}
              onChange={(e) => update({ thanks: { ...draft.thanks, redirectUrl: e.target.value } })}
            />
          </label>
        </section>

        <section>
          <h3 className={sectionTitle}>{t("dbForm.embed")}</h3>
          <textarea readOnly className={`${inputClass} font-mono text-xs`} rows={2} value={embed} onFocus={(e) => e.target.select()} data-form-embed />
        </section>

        {preview && (
          <section className="rounded-lg border border-dashed border-neutral-300 p-4 dark:border-neutral-700" data-form-preview>
            <h3 className="mb-1 text-lg font-semibold">{draft.title || data.title}</h3>
            {draft.description && <p className="mb-4 text-sm whitespace-pre-line text-neutral-500">{draft.description}</p>}
            <FormQuestions questions={previewQuestions(draft, data.properties)} submitLabel={draft.submitLabel} disabled />
          </section>
        )}
      </div>

      <ErrorText error={error} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="button" variant="danger" onClick={() => void remove()} data-form-remove>
          {t("dbForm.remove")}
        </Button>
        <Button type="button" variant="ghost" className="ml-auto" onClick={() => setPreview((p) => !p)}>
          <Eye size={14} /> {t("dbForm.preview")}
        </Button>
        <Button type="button" disabled={!dirty && !saved} onClick={() => void save()} data-form-save>
          {saved ? (
            <>
              <Check size={14} /> {t("dbForm.saved")}
            </>
          ) : (
            t("dbForm.save")
          )}
        </Button>
      </div>
    </Modal>
  );
}

/** "Ask only if <earlier question> <is / is not / is answered / is empty> <value>". */
function ConditionEditor({
  condition,
  earlier,
  onChange,
}: {
  condition: FormCondition | null;
  earlier: DatabaseProperty[];
  onChange: (c: FormCondition | null) => void;
}) {
  const source = condition ? earlier.find((p) => p.id === condition.propertyId) : undefined;
  const needsValue = condition && (condition.op === "is" || condition.op === "is_not");
  const small = "py-0.5 text-xs";
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-form-condition>
      <span className="text-neutral-500">{t("dbForm.condition")}</span>
      <Select
        className={small}
        value={source?.id ?? ""}
        onChange={(e) => onChange(e.target.value ? { propertyId: e.target.value, op: condition?.op ?? "filled", value: "" } : null)}
      >
        <option value="">{t("dbForm.conditionAlways")}</option>
        {earlier.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      {condition && source && (
        <>
          <Select className={small} value={condition.op} onChange={(e) => onChange({ ...condition, op: e.target.value as FormConditionOp })}>
            {FORM_CONDITION_OPS.map((op) => (
              <option key={op} value={op}>
                {t(`dbForm.op.${op}` as MessageKey)}
              </option>
            ))}
          </Select>
          {needsValue &&
            (source.config.options ? (
              <Select className={small} value={condition.value} onChange={(e) => onChange({ ...condition, value: e.target.value })}>
                <option value="">{t("dbForm.choose")}</option>
                {source.config.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            ) : source.type === "checkbox" ? (
              <Select className={small} value={condition.value} onChange={(e) => onChange({ ...condition, value: e.target.value })}>
                <option value="">{t("dbForm.choose")}</option>
                <option value="true">{t("dbForm.checked")}</option>
                <option value="false">{t("dbForm.unchecked")}</option>
              </Select>
            ) : (
              <input
                className="w-28 rounded-md border border-neutral-300 bg-transparent px-1.5 py-0.5 text-xs dark:border-neutral-700"
                value={condition.value}
                placeholder={t("dbForm.conditionValue")}
                onChange={(e) => onChange({ ...condition, value: e.target.value })}
              />
            ))}
        </>
      )}
    </span>
  );
}
