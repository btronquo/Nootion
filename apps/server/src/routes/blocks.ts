import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notFound, parseBody, requireUser } from "../http.js";
import { locateBlock } from "../block-links.js";

const placeQuery = z.object({ page: z.string().max(100).optional() });

/** Links to blocks (block-links.ts). */
export const blockRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  // Where a block is now, for a link to it made in `page`: it may have moved since. 404 when the user can't read it.
  app.get<{ Params: { id: string } }>("/blocks/:id/place", async (req) => {
    const user = requireUser(req);
    const { page } = parseBody(placeQuery, req.query ?? {});
    const place = locateBlock(db, app.collab, user.id, req.params.id, page);
    if (!place) throw notFound();
    return place;
  });
};
