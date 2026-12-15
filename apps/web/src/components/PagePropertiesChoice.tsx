import { PROPERTIES_DISPLAYS, type PropertiesDisplay } from "@nootion/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { displayLabel } from "../database/propertyVisibility";

/**
 * The reader's own choice of how the properties of a database row opened as a page show: listed, folded or hidden
 * (My account › Appearance, and the guided tour).
 */
export function PagePropertiesChoice({ labelledBy, className = "" }: { labelledBy: string; className?: string }) {
  const { user, refresh } = useSession();
  const current = user?.pageProperties ?? "shown";
  const choose = async (pageProperties: PropertiesDisplay) => {
    await api("/auth/me", { method: "PATCH", body: { pageProperties } });
    await refresh();
  };
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={`inline-flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-800 ${className}`}>
      {PROPERTIES_DISPLAYS.map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={current === d}
          onClick={() => void choose(d)}
          className={`rounded-md px-3 py-1 text-sm ${current === d ? "bg-blue-600 text-white" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`}
          data-page-properties={d}
        >
          {displayLabel(d)}
        </button>
      ))}
    </div>
  );
}
