import { randomUUID } from "node:crypto";
import path from "node:path";
import { isLocale, t, type Locale, type PublicUser, type UserRole } from "@nootion/shared";
import { eq, sql } from "drizzle-orm";
import type { Db, DbLike } from "./db/index.js";
import { users, workspaceMembers, workspaces } from "./db/schema.js";
import { hashPassword } from "./auth/password.js";
import { guestKnownUserIds } from "./guests.js";

export type UserRow = typeof users.$inferSelect;

export const avatarsDir = (dataDir: string) => path.join(dataDir, "avatars");

/** The file name changes with every upload, so it doubles as a cache buster. */
export const avatarUrl = (u: Pick<UserRow, "id" | "avatar">) => (u.avatar ? `/api/users/${u.id}/avatar?v=${u.avatar}` : null);

/** Whether the pages and rows this person creates start full width (My account › Appearance). */
export function startsFullWidth(db: DbLike, userId: string): boolean {
  return db.select({ on: users.fullWidthPages }).from(users).where(eq(users.id, userId)).get()?.on ?? false;
}

export function toPublicUser(u: UserRow): PublicUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    avatarUrl: avatarUrl(u),
    role: u.role,
    disabled: u.disabled,
    locale: isLocale(u.locale) ? u.locale : "en",
    twoFactor: !!u.totpSecret,
    dailyNotes: u.dailyNotes,
    localGraph: u.localGraph,
    blockRestore: u.blockRestore,
    pdfPreview: u.pdfPreview,
    pageProperties: u.pageProperties,
    nameNewPages: u.nameNewPages,
    fullWidthPages: u.fullWidthPages,
    shortcuts: u.shortcuts ?? {},
    defaultCurrency: u.defaultCurrency,
    createdAt: u.createdAt.toISOString(),
  };
}

/**
 * Creates a user together with their private personal workspace (a guest has none: see guests.ts). `check` runs in
 * the same transaction, just before the account is written: throwing there creates nothing (the first account of the
 * server, made only while there is none, even when two requests come at once).
 */
export async function createUser(
  db: Db,
  input: { name: string; email: string; password: string; role: UserRole; locale: Locale },
  check?: (tx: DbLike) => void,
): Promise<UserRow> {
  const passwordHash = await hashPassword(input.password);
  return db.transaction((tx) => {
    check?.(tx);
    const user = tx
      .insert(users)
      .values({ id: randomUUID(), name: input.name, email: input.email, passwordHash, role: input.role, locale: input.locale })
      .returning()
      .get();
    if (input.role === "guest") return user;
    const workspaceId = randomUUID();
    tx.insert(workspaces)
      .values({ id: workspaceId, name: t("workspace.personal"), kind: "personal", createdBy: user.id })
      .run();
    tx.insert(workspaceMembers).values({ workspaceId, userId: user.id, role: "owner" }).run();
    return user;
  });
}

/**
 * Who a user sees in the directory: the people they work with, not every account of the server. That is the members
 * of the shared spaces they belong to (groups counted), the people of their groups, the people their pages are shared with, and, for pages shared with them, the
 * people of those pages (their space's members and the others they are shared with). Administrators see everyone (null).
 */
export function knownUserIds(db: Db, user: Pick<UserRow, "id" | "role">): Set<string> | null {
  if (user.role === "admin") return null;
  if (user.role === "guest") return guestKnownUserIds(db, user.id);
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
  const known = new Set<string>([user.id]);
  const add = (list: string[]) => list.forEach((id) => known.add(id));
  // Spaces the user belongs to, and those of the pages shared with them.
  // Counting groups: a space or a page shared with a group counts for everyone in it.
  const mine = ids(db.all<{ id: string }>(sql`SELECT DISTINCT workspace_id AS id FROM effective_workspace_members WHERE user_id = ${user.id}`));
  const guestOf = ids(
    db.all<{ id: string }>(
      sql`SELECT DISTINCT p.workspace_id AS id FROM effective_page_permissions pp JOIN pages p ON p.id = pp.page_id WHERE pp.user_id = ${user.id}`,
    ),
  );
  // The people of the user's groups.
  add(
    ids(
      db.all<{ id: string }>(
        sql`SELECT DISTINCT o.user_id AS id FROM group_members g JOIN group_members o ON o.group_id = g.group_id WHERE g.user_id = ${user.id}`,
      ),
    ),
  );
  const spaces = [...new Set([...mine, ...guestOf])];
  if (!spaces.length) return known;
  const list = sql.join(
    spaces.map((id) => sql`${id}`),
    sql`, `,
  );
  add(ids(db.all<{ id: string }>(sql`SELECT DISTINCT user_id AS id FROM effective_workspace_members WHERE workspace_id IN (${list})`)));
  add(
    ids(
      db.all<{ id: string }>(
        sql`SELECT DISTINCT pp.user_id AS id FROM effective_page_permissions pp JOIN pages p ON p.id = pp.page_id WHERE p.workspace_id IN (${list})`,
      ),
    ),
  );
  return known;
}
