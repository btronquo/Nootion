import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { anchorBlock, blockPreview, blockReferences, locateBlock, searchBlocks } from "../block-links.js";
import { requirePageRole } from "../permissions.js";
import { t, type BlockPreview } from "@nootion/shared";

const placeQuery = z.object({ page: z.string().max(100).optional() });
const searchQuery = z.object({
  q: z.string().max(200).optional(),
  page: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const anchorBody = z.object({ pageId: z.string().max(100), path: z.array(z.number().int().min(0)).min(1).max(60), type: z.string().max(100) });
const previewsBody = z.object({
  refs: z.array(z.object({ target: z.string().min(1).max(100), page: z.string().max(100).nullish() })).max(500),
});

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

  // The previews of several references at once (those of a page): one request instead of one per reference. Each
  // under "<block id> <page id or nothing>", null when the user can't read it.
  app.post("/blocks/previews", async (req) => {
    const user = requireUser(req);
    const { refs } = parseBody(previewsBody, req.body ?? {});
    const blocks: Record<string, BlockPreview | null> = {};
    for (const r of refs) {
      const key = `${r.target} ${r.page ?? ""}`;
      if (!(key in blocks)) blocks[key] = blockPreview(db, app.collab, user.id, r.target, r.page);
    }
    return { blocks };
  });

  // Blocks found by their words, to make a reference to them. Without words, those of `page`.
  app.get("/blocks/search", async (req) => {
    const user = requireUser(req);
    const { q, page, limit } = parseBody(searchQuery, req.query ?? {});
    return { blocks: searchBlocks(db, app.collab, user.id, q ?? "", { page, limit }) };
  });

  // Gives a block an id, for a reference to it (a block found without one): { pageId, path, type } from the search.
  app.post("/blocks/anchor", async (req) => {
    const user = requireUser(req);
    const { pageId, path, type } = parseBody(anchorBody, req.body ?? {});
    const { page } = requirePageRole(db, user.id, pageId, "editor");
    if (page.kind === "database") throw notFound();
    const blockId = await anchorBlock(app.collab, db, page.id, path, type);
    if (!blockId) throw new HttpError(409, "block_changed", t("error.blockChanged"));
    return { blockId, pageId: page.id };
  });

  // The page's blocks cited elsewhere, with the pages that cite them.
  app.get<{ Params: { id: string } }>("/pages/:id/block-references", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    return { blocks: blockReferences(db, app.collab, user.id, page.id) };
  });
};
