import { useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { appName, t, type PublicDatabaseForm, type SubmitDatabaseFormResult } from "@nootion/shared";
import { api } from "../lib/api";
import { BrandLogo, useBranding } from "../lib/branding";
import { pageIcon } from "../lib/icons";
import { Button } from "../components/ui";
import { localNow } from "../buttons/ButtonAction";
import { FormQuestions } from "../database/FormQuestions";
import { lockOf, PublicLock } from "./PublicLock";

/** The page around a database's form: wider than the sign-in card, so that long questions read well. */
function FormCard({ children }: { children: ReactNode }) {
  const branding = useBranding();
  return (
    <div className="flex min-h-full flex-col items-center bg-neutral-50 px-4 py-10 dark:bg-neutral-950">
      <div className="w-full max-w-xl rounded-xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8 dark:border-neutral-800 dark:bg-neutral-900">
        {children}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-neutral-400" data-powered-by>
        <BrandLogo size={14} /> {branding.customName || branding.logoUrl ? t("branding.poweredBy") : appName()}
      </p>
    </div>
  );
}

/** A database's form opened from its public link: each answer becomes a row, then the thank-you page shows. */
export function DatabaseFormPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const key = ["database-form", token];
  const form = useQuery({ queryKey: key, queryFn: () => api<PublicDatabaseForm>(`/database-forms/${token}`), retry: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<SubmitDatabaseFormResult | null>(null);
  const [round, setRound] = useState(0);

  if (form.isLoading) return <FormCard>{t("common.loading")}</FormCard>;
  const lock = lockOf(form.error);
  if (lock) return <PublicLock lock={lock} unlockPath={`/database-forms/${token}/unlock`} onUnlocked={() => void qc.invalidateQueries({ queryKey: key })} />;
  const data = form.data;
  if (!data) {
    return (
      <FormCard>
        <p className="text-center text-sm text-neutral-600 dark:text-neutral-400" data-form-not-found>
          {t("dbForm.notFound")}
        </p>
      </FormCard>
    );
  }

  async function submit(answers: Record<string, unknown>, website: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<SubmitDatabaseFormResult>(`/database-forms/${token}`, { method: "POST", body: { answers, now: localNow(), website } });
      if (res.redirect) {
        window.location.assign(res.redirect);
        return;
      }
      setDone(res);
      setRound((n) => n + 1);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const icon = pageIcon(data.icon);
  return (
    <FormCard>
      {done ? (
        <div className="space-y-4 py-6 text-center" data-form-thanks>
          <CheckCircle2 size={40} className="mx-auto text-green-600" />
          <h1 className="text-xl font-semibold">{done.title || t("dbForm.thanksDefault")}</h1>
          {done.message && <p className="text-sm whitespace-pre-line text-neutral-600 dark:text-neutral-400">{done.message}</p>}
          {done.again && (
            <Button variant="ghost" onClick={() => setDone(null)} data-form-again>
              {t("dbForm.again")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <header className="mb-6">
            {icon && <div className="mb-2 text-3xl">{icon}</div>}
            <h1 className="text-2xl font-semibold" data-form-title>
              {data.title}
            </h1>
            {data.description && <p className="mt-2 text-sm whitespace-pre-line text-neutral-600 dark:text-neutral-400">{data.description}</p>}
          </header>
          {data.accepting ? (
            <FormQuestions
              key={round}
              questions={data.questions}
              submitLabel={data.submitLabel}
              busy={busy}
              error={error}
              onSubmit={(a, w) => void submit(a, w)}
            />
          ) : (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" data-form-closed>
              {t("dbForm.closed")}
            </p>
          )}
        </>
      )}
    </FormCard>
  );
}
