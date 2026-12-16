import { useRef } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  DatabaseBackup,
  ImageIcon,
  KeyRound,
  LayoutTemplate,
  LayoutPanelLeft,
  Mail,
  Palette,
  Puzzle,
  ScrollText,
  ShieldCheck,
  Type,
  UserPlus,
  UserRound,
  Users,
  UsersRound,
} from "lucide-react";
import { t, type PublicUser, type MemberRole } from "@nootion/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Button, ErrorText, Rich } from "../components/ui";
import { PluginsAdmin } from "./PluginsAdmin";
import { BackupsAdmin } from "./BackupsAdmin";
import { MailAdmin } from "./MailAdmin";
import { SsoAdmin } from "./SsoAdmin";
import { SecurityAdmin } from "./SecurityAdmin";
import { BrandingAdmin } from "./BrandingAdmin";
import { CoverSearchAdmin } from "./CoverSearchAdmin";
import { FontsAdmin } from "./FontsAdmin";
import { GalleryAdmin } from "./GalleryAdmin";
import { SitesAdmin } from "./SitesAdmin";
import { FormsAdmin } from "./FormsAdmin";
import { GuestsAdmin } from "./GuestsAdmin";
import { GroupsAdmin } from "./GroupsAdmin";
import { AuditLogAdmin } from "./AuditLogAdmin";
import { InviteAdmin } from "./InviteAdmin";
import { SetupAssistantCard } from "./SetupAssistant";
import { UpdateBanner, VersionLine } from "../components/UpdateNotice";
import { SectionCard, SectionNav, useCurrentSection, useScrollToHash, type NavSection } from "../components/SectionNav";
import { askConfirm } from "../lib/confirm";

/** The page's sections, in order: the menu on the left and the cards share these ids. */
const SECTIONS: NavSection[] = [
  { id: "users", icon: Users, label: () => t("admin.nav.users") },
  { id: "groups", icon: UsersRound, label: () => t("admin.nav.groups") },
  { id: "guests", icon: UserRound, label: () => t("admin.nav.guests") },
  { id: "invite", icon: UserPlus, label: () => t("admin.nav.invite") },
  { id: "backups", icon: DatabaseBackup, label: () => t("admin.nav.backups") },
  { id: "mail", icon: Mail, label: () => t("admin.nav.mail") },
  { id: "sso", icon: KeyRound, label: () => t("admin.nav.sso") },
  { id: "branding", icon: Palette, label: () => t("admin.nav.branding") },
  { id: "covers", icon: ImageIcon, label: () => t("admin.nav.covers") },
  { id: "fonts", icon: Type, label: () => t("admin.nav.fonts") },
  { id: "templates", icon: LayoutTemplate, label: () => t("admin.nav.templates") },
  { id: "sites", icon: LayoutPanelLeft, label: () => t("admin.nav.sites") },
  { id: "forms", icon: ClipboardList, label: () => t("admin.nav.forms") },
  { id: "security", icon: ShieldCheck, label: () => t("admin.nav.security") },
  { id: "activity", icon: ScrollText, label: () => t("admin.nav.activity") },
  { id: "plugins", icon: Puzzle, label: () => t("admin.nav.plugins") },
];

export function AdminPage() {
  const { user: me } = useSession();
  const qc = useQueryClient();
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<{ users: PublicUser[] }>("/admin/users"),
  });
  // Attached files kept in a bucket (FILES_S3_BUCKET), which backups leave out.
  const filesBucket = useQuery({
    queryKey: ["admin", "backups", "files"],
    queryFn: async () => (await api<{ filesBucket: string | null }>("/admin/backups/schedule")).filesBucket,
  });
  const content = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useCurrentSection(content, SECTIONS[0].id);
  // A link to a section (/admin#sso) opens on it.
  const { hash } = useLocation();
  useScrollToHash(content, SECTIONS.some((x) => `#${x.id}` === hash) ? hash : "", "admin-");

  const updateUser = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { role?: MemberRole; disabled?: boolean } }) =>
      api(`/admin/users/${id}`, { method: "PATCH", body: patch }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  const resetTwoFactor = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/2fa`, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="mb-6 text-2xl font-bold">{t("admin.title")}</h1>
      <UpdateBanner />
      <SetupAssistantCard />
      <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
        <SectionNav sections={SECTIONS} label={t("admin.nav.label")} prefix="admin-" current={current} onPick={setCurrent} />
        <div ref={content} className="space-y-6">
          <SectionCard id="users" prefix="admin-">
            <section>
              <h2 className="mb-3 text-lg font-semibold">{t("admin.users")}</h2>
              <ErrorText error={updateUser.error} />
              <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
                <table className="w-full text-sm">
                  <thead className="bg-neutral-50 text-left text-neutral-500 dark:bg-neutral-950">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("auth.name")}</th>
                      <th className="px-3 py-2 font-medium">{t("auth.email")}</th>
                      <th className="px-3 py-2 font-medium">{t("admin.role")}</th>
                      <th className="px-3 py-2 font-medium">{t("admin.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Guests have their own list, below. */}
                    {users.data?.users
                      .filter((u) => u.role !== "guest")
                      .map((u) => (
                        <tr key={u.id} className="border-t border-neutral-200 dark:border-neutral-800">
                          <td className="px-3 py-2">
                            {u.name}
                            {u.twoFactor && (
                              <span
                                className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-300"
                                title={t("twoFactor.title")}
                              >
                                {t("twoFactor.badge")}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-neutral-500">{u.email}</td>
                          <td className="px-3 py-2">
                            <select
                              className="rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700"
                              value={u.role}
                              onChange={(e) =>
                                updateUser.mutate({
                                  id: u.id,
                                  patch: { role: e.target.value as MemberRole },
                                })
                              }
                            >
                              <option value="member">{t("admin.member")}</option>
                              <option value="admin">{t("admin.admin")}</option>
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            {u.id === me?.id ? (
                              <span className="text-neutral-400">{t("common.you")}</span>
                            ) : (
                              <Button
                                variant={u.disabled ? "ghost" : "danger"}
                                onClick={() =>
                                  updateUser.mutate({
                                    id: u.id,
                                    patch: { disabled: !u.disabled },
                                  })
                                }
                              >
                                {u.disabled ? t("admin.enable") : t("admin.disable")}
                              </Button>
                            )}
                            {u.twoFactor && u.id !== me?.id && (
                              <Button
                                variant="ghost"
                                className="ml-2"
                                onClick={async () => {
                                  if (
                                    await askConfirm(
                                      t("twoFactor.adminResetConfirm", {
                                        name: u.name,
                                      }),
                                      { danger: true },
                                    )
                                  )
                                    resetTwoFactor.mutate(u.id);
                                }}
                              >
                                {t("twoFactor.adminReset")}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          </SectionCard>

          <SectionCard id="groups" prefix="admin-">
            <GroupsAdmin />
          </SectionCard>

          <SectionCard id="guests" prefix="admin-">
            <GuestsAdmin />
          </SectionCard>

          <SectionCard id="invite" prefix="admin-">
            <InviteAdmin />
          </SectionCard>

          <SectionCard id="backups" prefix="admin-">
            <section>
              <h2 className="mb-1 text-lg font-semibold">{t("admin.backup")}</h2>
              <p className="mb-3 text-sm text-neutral-500">
                <Rich text={t("admin.backupHelp")} />
              </p>
              {filesBucket.data && (
                <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <Rich text={t("admin.backupFilesInBucket", { bucket: filesBucket.data })} />
                </p>
              )}
              <a
                href="/api/admin/backup"
                download
                className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
              >
                {t("admin.downloadBackup")}
              </a>
            </section>
            <div className="mt-6 border-t border-neutral-200 pt-6 dark:border-neutral-800">
              <BackupsAdmin />
            </div>
          </SectionCard>

          <SectionCard id="mail" prefix="admin-">
            <MailAdmin />
          </SectionCard>

          <SectionCard id="sso" prefix="admin-">
            <SsoAdmin />
          </SectionCard>

          <SectionCard id="branding" prefix="admin-">
            <BrandingAdmin />
          </SectionCard>

          <SectionCard id="covers" prefix="admin-">
            <CoverSearchAdmin />
          </SectionCard>

          <SectionCard id="fonts" prefix="admin-">
            <FontsAdmin />
          </SectionCard>

          <SectionCard id="templates" prefix="admin-">
            <GalleryAdmin />
          </SectionCard>

          <SectionCard id="sites" prefix="admin-">
            <SitesAdmin />
          </SectionCard>

          <SectionCard id="forms" prefix="admin-">
            <FormsAdmin />
          </SectionCard>

          <SectionCard id="security" prefix="admin-">
            <SecurityAdmin />
          </SectionCard>

          <SectionCard id="activity" prefix="admin-">
            <AuditLogAdmin />
          </SectionCard>

          <SectionCard id="plugins" prefix="admin-">
            <PluginsAdmin />
          </SectionCard>

          <VersionLine />
        </div>
      </div>
    </div>
  );
}
