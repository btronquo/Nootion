import type { FastifyPluginAsync } from "fastify";
import { captureInput } from "@nootion/shared";
import { parseBody, requireUser } from "../http.js";
import { capture, ensureInbox, inboxItems } from "../inbox.js";
import { requirePageRole } from "../permissions.js";
import { fromAutomation } from "../automations.js";

/** Each user's inbox: quick notes, filed later. */
export const inboxRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** The inbox, for whoever may write in it: with an API token, one that reaches the personal space, read and write. */
  const inboxOf = (userId: string, min: "viewer" | "editor") => {
    const pageId = ensureInbox(db, userId);
    requirePageRole(db, userId, pageId, min);
    return pageId;
  };

  app.get("/inbox", async (req) => {
    const pageId = inboxOf(requireUser(req).id, "viewer");
    return { pageId, items: inboxItems(db, pageId) };
  });

  app.post("/inbox", async (req) => {
    const user = requireUser(req);
    const inboxId = inboxOf(user.id, "editor");
    const page = await capture(db, app.collab, user.id, parseBody(captureInput, req.body));
    // Automations of the inbox ("a page is added") go off once the note is written.
    if (!fromAutomation(req)) await app.automations.pageAdded(inboxId, page.id);
    return { page };
  });
};
