import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { effectiveFont, fontFileExtension, fontStack, type PageFonts } from "@nootion/shared";
import { workspaceMembers, workspaces } from "../src/db/schema.js";
import { applyChanges, changesSince, type SyncChange } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin, asDesktopApp } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let ws: string;

// The first bytes are enough: the server reads the type from them.
const WOFF2 = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(60, 1)]);
const TTF = Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(60, 2)]);
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

const upload = (c: Client, data: Buffer, filename = "Inter-Regular.woff2", name?: string) => {
  const boundary = "----nootion";
  const parts = [
    ...(name !== undefined ? [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="name"\r\n\r\n${name}\r\n`)] : []),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ];
  return c.request("POST", "/api/admin/fonts", Buffer.concat(parts), { "content-type": `multipart/form-data; boundary=${boundary}` });
};
const fontsOf = async (c: Client): Promise<PageFonts> => (await c.get("/api/fonts")).json().fonts;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

describe("fonts of the server", () => {
  it("are Sans by default, with no added font, for everyone (signed in or not)", async () => {
    expect(await fontsOf(new Client(app))).toEqual({ default: "sans", fonts: [] });
  });

  it("adds a font file, served to everyone, named after the file or the given name", async () => {
    expect((await upload(alice, WOFF2)).statusCode).toBe(403);
    const res = await upload(boris, WOFF2);
    expect(res.statusCode).toBe(200);
    const { id } = res.json();
    expect(id).toMatch(/^font-[a-f0-9]{16}$/);
    const fonts = await fontsOf(new Client(app));
    expect(fonts.fonts).toEqual([{ id, name: "Inter Regular", url: `/api/fonts/${id}.woff2` }]);

    const file = await new Client(app).get(fonts.fonts[0]!.url!);
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("font/woff2");
    expect(file.headers["cache-control"]).toContain("immutable");
    expect(file.rawPayload.equals(WOFF2)).toBe(true);

    const named = (await upload(boris, TTF, "x.ttf", "Ma Police")).json();
    expect((await fontsOf(boris)).fonts[1]).toEqual({ id: named.id, name: "Ma Police", url: `/api/fonts/${named.id}.ttf` });
  });

  it("refuses files that aren't fonts, and names that could break out of CSS", async () => {
    expect((await upload(boris, PNG, "logo.woff2")).statusCode).toBe(400);
    expect((await upload(boris, WOFF2, "a.woff2", 'Evil"; } body { x')).statusCode).toBe(400);
    expect((await boris.post("/api/admin/fonts/local", { name: "a</style>" })).statusCode).toBe(400);
    expect((await fontsOf(boris)).fonts).toEqual([]);
    // Only fonts of the server are served from the folder.
    expect((await new Client(app).get("/api/fonts/font-0000000000000000.woff2")).statusCode).toBe(404);
    expect((await new Client(app).get("/api/fonts/..%2Fnootion.db")).statusCode).toBe(404);
  });

  it("adds a font installed on computers, renames it, makes it the default and removes it", async () => {
    expect((await alice.post("/api/admin/fonts/local", { name: "Calibri" })).statusCode).toBe(403);
    const { id } = (await boris.post("/api/admin/fonts/local", { name: "Calibri" })).json();
    expect((await fontsOf(boris)).fonts).toEqual([{ id, name: "Calibri", url: null }]);

    expect((await boris.patch(`/api/admin/fonts/${id}`, { name: "Calibri Light" })).statusCode).toBe(200);
    expect((await alice.put("/api/admin/fonts/default", { font: id })).statusCode).toBe(403);
    expect((await boris.put("/api/admin/fonts/default", { font: "font-0123456789abcdef" })).statusCode).toBe(404);
    expect((await boris.put("/api/admin/fonts/default", { font: id })).json().fonts).toEqual({
      default: id,
      fonts: [{ id, name: "Calibri Light", url: null }],
    });

    // The general settings form doesn't touch the fonts.
    await boris.put("/api/admin/settings", { appName: "Acme", pageFont: "mono", customFonts: [] });
    expect((await fontsOf(boris)).default).toBe(id);

    // Removing the default font brings Sans back.
    expect((await boris.delete(`/api/admin/fonts/${id}`)).statusCode).toBe(200);
    expect(await fontsOf(boris)).toEqual({ default: "sans", fonts: [] });
    expect((await boris.put("/api/admin/fonts/default", { font: "serif" })).json().fonts.default).toBe("serif");
  });

  it("deletes the file of a removed font", async () => {
    const { id } = (await upload(boris, WOFF2)).json();
    const url = `/api/fonts/${id}.woff2`;
    expect((await new Client(app).get(url)).statusCode).toBe(200);
    await boris.delete(`/api/admin/fonts/${id}`);
    expect((await new Client(app).get(url)).statusCode).toBe(404);
  });
});

describe("the font of a page", () => {
  it("follows the server's default until the page chooses its own", async () => {
    const page = await boris.createPage(ws, "Lettre");
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBeNull();
    expect((await boris.patch(`/api/pages/${page}`, { font: "serif" })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBe("serif");
    expect((await boris.patch(`/api/pages/${page}`, { font: "comic-sans" })).statusCode).toBe(400);
    const { id } = (await upload(boris, WOFF2)).json();
    await boris.patch(`/api/pages/${page}`, { font: id });
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBe(id);
    await boris.patch(`/api/pages/${page}`, { font: null });
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBeNull();
  });

  it("can be changed on a locked page (it isn't content)", async () => {
    const page = await boris.createPage(ws, "Modèle");
    await boris.patch(`/api/pages/${page}`, { font: "mono", locked: true });
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBe("mono");
    await boris.patch(`/api/pages/${page}`, { font: "serif" });
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBe("serif");
  });

  it("goes back to the default when its font is removed", () => {
    const fonts: PageFonts = {
      default: "font-0123456789abcdef",
      fonts: [{ id: "font-0123456789abcdef", name: "Inter", url: "/api/fonts/font-0123456789abcdef.woff2" }],
    };
    expect(effectiveFont(null, fonts)).toBe("font-0123456789abcdef");
    expect(effectiveFont("serif", fonts)).toBe("serif");
    expect(effectiveFont("font-ffffffffffffffff", fonts)).toBe("font-0123456789abcdef");
    expect(effectiveFont("font-ffffffffffffffff", { default: "font-ffffffffffffffff", fonts: [] })).toBe("sans");
    expect(fontStack("font-0123456789abcdef", fonts)).toMatch(/^"nootion-font-0123456789abcdef", /);
    expect(fontStack("font-0123456789abcdef", { default: "sans", fonts: [{ id: "font-0123456789abcdef", name: "Calibri", url: null }] })).toMatch(
      /^"Calibri", /,
    );
    expect(fontStack("mono", fonts)).toContain("monospace");
  });

  it("recognises font files by their first bytes", () => {
    expect(fontFileExtension(WOFF2)).toBe("woff2");
    expect(fontFileExtension(Buffer.from("wOFF...."))).toBe("woff");
    expect(fontFileExtension(Buffer.from("OTTO...."))).toBe("otf");
    expect(fontFileExtension(TTF)).toBe("ttf");
    expect(fontFileExtension(PNG)).toBeNull();
  });

  it("is shown on public pages", async () => {
    const page = await boris.createPage(ws, "Publique");
    await boris.patch(`/api/pages/${page}`, { font: "serif" });
    const link = await boris.put(`/api/pages/${page}/public-link`, {});
    expect(link.statusCode).toBe(200);
    const token = link.json().link.token;
    expect((await new Client(app).get(`/api/public/${token}/pages/${page}`)).json().page.font).toBe("serif");
  });
});

describe("the desktop sync", () => {
  it("carries the font of a page like its other fields", async () => {
    const local = await makeApp();
    const onLocal = await setupAdmin(local);
    const shared = (await boris.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const me = await onLocal.id();
    local.db.insert(workspaces).values({ id: shared, name: "Famille", kind: "shared", createdBy: me }).run();
    local.db.insert(workspaceMembers).values({ workspaceId: shared, userId: me, role: "owner" }).run();
    const page = await boris.createPage(shared, "Recette");
    await boris.patch(`/api/pages/${page}`, { font: "serif" });

    // The sync routes, called as the desktop app does.
    asDesktopApp(boris);
    const res = await boris.get(`/api/sync/${shared}/changes?since=0&peer=local-peer-0001`);
    await applyChanges(local.db, local.collab, shared, "server", (res.json() as { changes: SyncChange[] }).changes);
    expect((await onLocal.get(`/api/pages/${page}`)).json().page.font).toBe("serif");

    // Changed on the computer: changed on the server after the next sync.
    await onLocal.patch(`/api/pages/${page}`, { font: "mono" });
    const mine = changesSince(local.db, shared, 0, "server", 10_000);
    expect((await boris.post(`/api/sync/${shared}/push`, { peer: "local-peer-0001", changes: mine.changes })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}`)).json().page.font).toBe("mono");
    await local.close();
  });
});
