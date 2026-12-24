import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "./db/index.js";
import { instanceSettings } from "./db/schema.js";
import { decryptSecret, encryptSecret, secretKey } from "./secrets.js";

/**
 * The secret webhook steps sign their requests with, as Standard Webhooks (https://www.standardwebhooks.com) asks.
 * One for the server, made and shown by administrators ("Administration › Security"), and kept encrypted beside the
 * server's settings. It never goes in a step: a button's settings are in its page, which its readers see.
 */
const ROW = "webhook-signing";
const PREFIX = "whsec_";

const keyOf = (appSecret: string) => secretKey(appSecret, "nootion-webhook-signing");

/** The secret ("whsec_…"), or null when there is none (or APP_SECRET changed and it can't be read any more). */
export function getSigningSecret(db: Db, appSecret: string): string | null {
  const row = db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW)).get();
  const stored = (row?.config as { secret?: unknown } | undefined)?.secret;
  return typeof stored === "string" ? decryptSecret(keyOf(appSecret), stored) : null;
}

/** Makes a new secret, which replaces the old one: receivers have to be given it again. */
export function newSigningSecret(db: Db, appSecret: string): string {
  const secret = PREFIX + randomBytes(32).toString("base64");
  const config = { secret: encryptSecret(keyOf(appSecret), secret) };
  db.insert(instanceSettings)
    .values({ id: ROW, config })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { config, updatedAt: new Date() } })
    .run();
  return secret;
}

export function removeSigningSecret(db: Db): void {
  db.delete(instanceSettings).where(eq(instanceSettings.id, ROW)).run();
}

/**
 * The headers of a signed request: an id, the time (in seconds) and "v1,<signature>", the HMAC-SHA256 of
 * "<id>.<time>.<body>" with the secret's bytes, in base64. The time lets receivers turn down replayed requests.
 */
export function signatureHeaders(secret: string, body: string, now = new Date()): Record<string, string> {
  const id = `msg_${randomUUID()}`;
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const key = Buffer.from(secret.startsWith(PREFIX) ? secret.slice(PREFIX.length) : secret, "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` };
}
