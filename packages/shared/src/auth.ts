import { z } from "zod";
import { LOCALES, t, type Locale } from "./i18n/index.js";
import { propertiesDisplaySchema, type PropertiesDisplay } from "./page-properties.js";
import { shortcutsSchema, type ShortcutId } from "./shortcuts.js";
import { currencySchema } from "./databases.js";

/** A guest only sees the pages shared with them: no space of their own, no shared spaces, no directory, no tokens. */
export const USER_ROLES = ["admin", "member", "guest"] as const;
export type UserRole = (typeof USER_ROLES)[number];
/** The roles an administrator gives: a guest is always invited from a page, and stops being one by becoming a member. */
export const MEMBER_ROLES = ["admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z
  .string()
  .min(8, { error: () => t("auth.passwordTooShort") })
  .max(256);
export const nameSchema = z.string().trim().min(1).max(100);

export const localeSchema = z.enum(LOCALES);

export const setupInput = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  locale: localeSchema.optional(),
});
export type SetupInput = z.infer<typeof setupInput>;

export const loginInput = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});
export type LoginInput = z.infer<typeof loginInput>;

/** The second step of signing in: a code from the authenticator app, or a recovery code. */
export const twoFactorCodeInput = z.object({ code: z.string().trim().min(1).max(32) });

/** Turning two-factor sign-in on or off, or new recovery codes, ask for the password again. */
export const twoFactorPasswordInput = z.object({ password: z.string().min(1).max(256) });

/** What the account page shows about two-factor sign-in. */
export interface TwoFactorStatus {
  enabled: boolean;
  recoveryCodesLeft: number;
}

/** A secret to add to the authenticator app, before it is confirmed with a code. */
export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  /** The same link as a QR code, in SVG. */
  qrSvg: string;
}

/** Adding a passkey asks for the password again, as turning two-factor sign-in on does. */
export const passkeyOptionsInput = z.object({ password: z.string().min(1).max(256) });

/** The device's answer (WebAuthn JSON), checked on the server; the name tells passkeys apart in the list. */
export const passkeyAddInput = z.object({
  name: z.string().trim().max(100).optional(),
  response: z.record(z.string(), z.unknown()),
});

export const passkeyRenameInput = z.object({ name: z.string().trim().min(1).max(100) });

/** Signing in with a passkey: the device's signed answer to the challenge. */
export const passkeyLoginInput = z.object({ response: z.record(z.string(), z.unknown()) });

/** A passkey, as its owner sees it in the list. */
export interface PasskeyInfo {
  id: string;
  name: string;
  /** Synced to the person's other devices (a password manager, the phone's keychain). */
  backedUp: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

/** What the account page shows about passkeys. */
export interface PasskeysStatus {
  /** Passkeys need HTTPS (or localhost) and the address set in APP_URL. */
  available: boolean;
  /** The address passkeys are tied to (the origin of APP_URL). */
  origin: string;
  passkeys: PasskeyInfo[];
}

export const createInvitationInput = z.object({
  email: emailSchema.optional(),
  role: z.enum(MEMBER_ROLES).default("member"),
});
export type CreateInvitationInput = z.infer<typeof createInvitationInput>;

export const acceptInvitationInput = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  locale: localeSchema.optional(),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationInput>;

export const updateUserInput = z.object({
  role: z.enum(MEMBER_ROLES).optional(),
  disabled: z.boolean().optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserInput>;

/** Changes to one's own account. Changing the email or the password requires the current password. */
/** Deleting one's own account asks for the password again. */
export const deleteMeInput = z.object({ password: z.string().min(1).max(200) });

export const updateMeInput = z
  .object({
    name: nameSchema.optional(),
    email: emailSchema.optional(),
    newPassword: passwordSchema.optional(),
    currentPassword: z.string().max(256).optional(),
    locale: localeSchema.optional(),
    dailyNotes: z.boolean().optional(),
    localGraph: z.boolean().optional(),
    blockRestore: z.boolean().optional(),
    pdfPreview: z.boolean().optional(),
    pageProperties: propertiesDisplaySchema.optional(),
    nameNewPages: z.boolean().optional(),
    fullWidthPages: z.boolean().optional(),
    /** The app-wide shortcuts changed from the defaults, all of them: those left out go back to their default. */
    shortcuts: shortcutsSchema.optional(),
    defaultCurrency: currencySchema.optional(),
  })
  .strict();
export type UpdateMeInput = z.infer<typeof updateMeInput>;

export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  /** URL of the profile picture, or null. */
  avatarUrl: string | null;
  role: UserRole;
  disabled: boolean;
  /** Interface language. */
  locale: Locale;
  /** Signing in with the password also asks for a code from an authenticator app. */
  twoFactor: boolean;
  /** "Today's note" is shown (sidebar, palette, Ctrl+Alt+J): off until the person turns it on. */
  dailyNotes: boolean;
  /** "Local graph" is offered in the page menus and the palette: on until the person turns it off. */
  localGraph: boolean;
  /** "Restore this block" is offered on the changes shown in a page's history: on until the person turns it off. */
  blockRestore: boolean;
  /** Attached PDFs show their pages inside the page, with highlights: on until the person turns it off. */
  pdfPreview: boolean;
  /** How the properties of database rows opened as pages show, unless a page chooses for everyone: listed by default. */
  pageProperties: PropertiesDisplay;
  /** A page they create opens with the cursor in its title, its text selected: on until the person turns it off. */
  nameNewPages: boolean;
  /** The pages and database rows they create start full width: off until the person turns it on. */
  fullWidthPages: boolean;
  /** The app-wide keyboard shortcuts they changed (My account › Shortcuts); "" turns one off. See resolveShortcuts. */
  shortcuts: Partial<Record<ShortcutId, string>>;
  /** The currency of the currency columns they create (ISO 4217): the euro until the person picks another. */
  defaultCurrency: string;
  createdAt: string;
}

export interface InvitationInfo {
  id: string;
  email: string | null;
  role: UserRole;
  /** A guest's invitation: the page shared with them once they have an account. */
  page: { id: string; title: string } | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

/** A guest, as administrators see them: with the pages shared with them. */
export interface GuestInfo extends PublicUser {
  pages: { id: string; title: string; role: "full" | "editor" | "commenter" | "viewer" }[];
}
