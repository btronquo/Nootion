import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { saveThemesInput } from "@nootion/shared";
import { users } from "../db/schema.js";
import { parseBody, requireUser } from "../http.js";

/** Each user's colour themes (My account › Themes): kept on the account, so that they follow it from one device to the next. */
export const themeRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  app.get("/account/themes", async (req) => {
    const user = requireUser(req);
    const themes = db.select({ themes: users.themes }).from(users).where(eq(users.id, user.id)).get()?.themes ?? [];
    return { themes };
  });

  // The whole list at once: adding, changing, deleting and importing all save it this way.
  app.put("/account/themes", async (req) => {
    const user = requireUser(req);
    const { themes } = parseBody(saveThemesInput, req.body);
    db.update(users).set({ themes }).where(eq(users.id, user.id)).run();
    return { themes };
  });
};
