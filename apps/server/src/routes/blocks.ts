import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notFound, parseBody, requireUser } from "../http.js";
import { blockPreview, blockReferences, locateBlock } from "../block-links.js";
import { requirePageRole } from "../permissions.js";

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
    return { pageId: place.pageId, blockId: place.blockId };
  });

  // What a reference to a block shows (its text now, its page). 404 when the user can't read it: "Block not found".
  app.get<{ Params: { id: string } }>("/blocks/:id/preview", async (req) => {
    const user = requireUser(req);
    const { page } = parseBody(placeQuery, req.query ?? {});
    const preview = blockPreview(db, app.collab, user.id, req.params.id, page);
    if (!preview) throw notFound();
    return { block: preview };
  });

  // The page's blocks cited elsewhere, with the pages that cite them.
  app.get<{ Params: { id: string } }>("/pages/:id/block-references", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    return { blocks: blockReferences(db, app.collab, user.id, page.id) };
  });
};
