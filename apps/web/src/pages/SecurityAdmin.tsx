import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { t, type InstanceSettings } from "@nootion/shared";
import { api } from "../lib/api";
import { Button, ErrorText } from "../components/ui";
import { askConfirm } from "../lib/confirm";
import { CopyRow } from "./SsoAdmin";

const key = ["admin", "settings"];

/** Server-wide security choices: what is off by default and administrators may turn on. */
export function SecurityAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: key, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const s = settings.data;
  if (!s) return null;

  async function save(patch: Partial<InstanceSettings>) {
    setError(null);
    setSaved(false);
    try {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: { ...s, ...patch } });
      qc.setQueryData(key, res.settings);
      await qc.invalidateQueries({ queryKey: ["webhook-policy"] });
      setSaved(true);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <section data-security-admin>
      <h2 className="mb-3 text-lg font-semibold">{t("admin.security")}</h2>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={s.webhookPrivateNetworks} onChange={(e) => void save({ webhookPrivateNetworks: e.target.checked })} />
        <span>
          <span className="block font-medium">{t("admin.webhookPrivate")}</span>
          <span className="block text-neutral-500">{t("admin.webhookPrivateHelp")}</span>
        </span>
      </label>
      {saved && (
        <p className="mt-2 flex items-center gap-1 text-sm text-green-600">
          <Check size={14} /> {t("admin.securitySaved")}
        </p>
      )}
      <ErrorText error={error} />
      <WebhookSecret />
    </section>
  );
}

const secretKey = ["admin", "webhook-secret"];

/** The secret webhook steps sign their requests with: made, shown, replaced or removed here. */
function WebhookSecret() {
  const qc = useQueryClient();
  const secret = useQuery({ queryKey: secretKey, queryFn: async () => (await api<{ secret: string | null }>("/admin/webhook-secret")).secret });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!secret.isSuccess) return null;
  const value = secret.data;

  async function act(method: "POST" | "DELETE") {
    if (value && !(await askConfirm(t(method === "POST" ? "admin.webhookSecretConfirmNew" : "admin.webhookSecretConfirmRemove"), { danger: true }))) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ secret?: string }>("/admin/webhook-secret", method === "POST" ? { method, body: {} } : { method });
      qc.setQueryData(secretKey, res.secret ?? null);
      await qc.invalidateQueries({ queryKey: ["webhook-policy"] });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800" data-webhook-secret>
      <h3 className="font-semibold">{t("admin.webhookSecret")}</h3>
      <p className="text-sm text-neutral-500">{t("admin.webhookSecretHelp")}</p>
      {value ? <CopyRow label={t("admin.webhookSecret")} value={value} /> : <p className="text-sm text-neutral-500">{t("admin.webhookSecretNone")}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={value ? "ghost" : "primary"} disabled={busy} onClick={() => void act("POST")}>
          {t(value ? "admin.webhookSecretNew" : "admin.webhookSecretCreate")}
        </Button>
        {value && (
          <Button type="button" variant="danger" className="ml-auto" disabled={busy} onClick={() => void act("DELETE")}>
            {t("admin.webhookSecretRemove")}
          </Button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}
