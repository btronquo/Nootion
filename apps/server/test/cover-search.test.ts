import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startFakeLibraries, type FakeLibraries } from "./photo-libraries-fake.js";
import { pages } from "../src/db/schema.js";
import { mergePage, type SyncPage } from "../src/sync.js";

let app: FastifyInstance;
let libs: FakeLibraries;
let boris: Client;

beforeEach(async () => {
  libs = await startFakeLibraries();
  app = await makeApp(undefined, {}, { coverEndpoints: libs.endpoints });
  boris = await setupAdmin(app);
});

afterEach(async () => {
  await app.close();
  await libs.close();
});

const page = async (id: string) => (await boris.get(`/api/pages/${id}`)).json().page;

describe("cover search settings", () => {
  it("offers Openverse by default, Unsplash and Pexels once a key is saved, and never sends keys back", async () => {
    expect((await boris.get("/api/covers/sources")).json().sources).toEqual(["openverse"]);
    expect((await boris.get("/api/admin/cover-search")).json().settings).toEqual({
      openverse: true,
      allowNonCommercial: false,
      unsplash: false,
      pexels: false,
    });

    const res = await boris.put("/api/admin/cover-search", {
      openverse: true,
      allowNonCommercial: false,
      unsplashKey: "good-unsplash",
      pexelsKey: "good-pexels",
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain("good-");
    expect((await boris.get("/api/covers/sources")).json().sources).toEqual(["openverse", "unsplash", "pexels"]);

    // A key left out is kept; null removes it; Openverse can be turned off.
    await boris.put("/api/admin/cover-search", { openverse: false, pexelsKey: null });
    expect((await boris.get("/api/admin/cover-search")).json().settings).toEqual({
      openverse: false,
      allowNonCommercial: false,
      unsplash: true,
      pexels: false,
    });
    expect((await boris.get("/api/covers/sources")).json().sources).toEqual(["unsplash"]);
    expect((await boris.get("/api/covers/search?source=openverse&q=mer")).statusCode).toBe(404);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await alice.get("/api/admin/cover-search")).statusCode).toBe(403);
    expect((await alice.put("/api/admin/cover-search", { unsplashKey: "x" })).statusCode).toBe(403);
    expect((await alice.get("/api/covers/sources")).json().sources).toEqual(["unsplash"]);
  });
});

describe("searching photo libraries", () => {
  it("leaves out non-commercial licences on Openverse unless allowed, and keeps answers a while", async () => {
    const res = await boris.get("/api/covers/search?source=openverse&q=mer");
    expect(res.statusCode).toBe(200);
    const { photos, more } = res.json();
    expect(photos.map((p: { id: string }) => p.id)).toEqual(["ov1", "ov3"]);
    expect(more).toBe(true);
    expect(photos[0]).toEqual({
      source: "openverse",
      id: "ov1",
      thumb: `${libs.url}/img/ov1-thumb.png`,
      width: 1600,
      height: 900,
      alt: "Mer ov1",
      credit: {
        source: "openverse",
        author: "Jeanne Photo",
        authorUrl: "https://example.org/jeanne",
        url: "https://example.org/photos/ov1",
        license: "CC BY 2.0",
        licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
      },
    });
    expect(libs.calls.filter((c) => c.startsWith("/openverse/v1/images/?")).at(-1)).toContain("license_type=commercial");

    // The same search again doesn't ask Openverse.
    const before = libs.calls.length;
    await boris.get("/api/covers/search?source=openverse&q=MER");
    expect(libs.calls.length).toBe(before);

    await boris.put("/api/admin/cover-search", { allowNonCommercial: true });
    const all = (await boris.get("/api/covers/search?source=openverse&q=mer")).json().photos;
    expect(all.map((p: { id: string }) => p.id)).toEqual(["ov1", "ov2", "ov3"]);
  });

  it("sends the keys of Unsplash and Pexels, and says when one is refused", async () => {
    expect((await boris.get("/api/covers/search?source=unsplash&q=sea")).statusCode).toBe(404);
    await boris.put("/api/admin/cover-search", { unsplashKey: "good-unsplash", pexelsKey: "wrong" });
    const us = (await boris.get("/api/covers/search?source=unsplash&q=sea")).json();
    expect(us.photos).toHaveLength(2);
    expect(us.photos[0].credit).toEqual({
      source: "unsplash",
      author: "Ansel Unsplash",
      authorUrl: "https://unsplash.example/@ansel?utm_source=nootion&utm_medium=referral",
      url: "https://unsplash.example/photos/us1?utm_source=nootion&utm_medium=referral",
    });
    expect(libs.calls.some((c) => c.startsWith("/unsplash/search/photos?query=sea") && c.endsWith(" Client-ID good-unsplash"))).toBe(true);

    const refused = await boris.get("/api/covers/search?source=pexels&q=sea");
    expect(refused.statusCode).toBe(502);
    expect(refused.json().message).toMatch(/clé/);
    await boris.put("/api/admin/cover-search", { pexelsKey: "good-pexels" });
    const px = (await boris.get("/api/covers/search?source=pexels&q=sea")).json();
    expect(px).toMatchObject({ more: true, photos: [{ id: "42", credit: { author: "Paula Pexels", url: "https://pexels.example/photo/42" } }] });
  });

  it("checks what it is asked", async () => {
    expect((await boris.get("/api/covers/search?source=flickr&q=mer")).statusCode).toBe(400);
    expect((await boris.get("/api/covers/search?source=openverse&q=")).statusCode).toBe(400);
    expect((await new Client(app).get("/api/covers/search?source=openverse&q=mer")).statusCode).toBe(401);
  });
});

describe("choosing a photo", () => {
  it("copies an Openverse photo into the page's files, with its credit", async () => {
    const ws = await boris.personalWorkspace();
    const id = await boris.createPage(ws, "Vacances");
    const res = await boris.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "ov1" });
    expect(res.statusCode).toBe(200);
    const pick = res.json();
    expect(pick.copied).toBe(true);
    expect(pick.cover).toMatch(/^\/api\/attachments\/[0-9a-f-]{36}$/);
    expect(pick.credit).toMatchObject({ source: "openverse", author: "Jeanne Photo", license: "CC BY 2.0" });
    const file = await boris.get(pick.cover);
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("image/png");

    expect((await boris.patch(`/api/pages/${id}`, { cover: pick.cover, coverPosition: 50, coverCredit: pick.credit })).statusCode).toBe(200);
    expect(await page(id)).toMatchObject({ cover: pick.cover, coverCredit: pick.credit });

    // Public links show the credit too.
    const link = (await boris.put(`/api/pages/${id}/public-link`, {})).json().link;
    expect((await new Client(app).get(`/api/public/${link.token}/pages/${id}`)).json().page.coverCredit).toEqual(pick.credit);

    // Another cover without a credit drops it, and the photo's file, used nowhere else, is removed.
    await boris.patch(`/api/pages/${id}`, { cover: "gradient:ocean" });
    expect(await page(id)).toMatchObject({ cover: "gradient:ocean", coverCredit: null });
    expect((await boris.get(pick.cover)).statusCode).toBe(404);
  });

  it("keeps a dropped cover's file while the page's content still shows it", async () => {
    const ws = await boris.personalWorkspace();
    const id = await boris.createPage(ws, "Album");
    expect((await boris.post(`/api/pages/${id}/cover/photo`, { source: "pexels", id: "42" })).statusCode).toBe(404);

    await boris.put("/api/admin/cover-search", { pexelsKey: "good-pexels" });
    const px = (await boris.post(`/api/pages/${id}/cover/photo`, { source: "pexels", id: "42" })).json();
    expect(px).toMatchObject({ copied: true, credit: { source: "pexels", author: "Paula Pexels" } });
    await boris.patch(`/api/pages/${id}`, { cover: px.cover, coverCredit: px.credit });
    app.db
      .update(pages)
      .set({ contentJson: { type: "doc", content: [{ type: "image", attrs: { src: px.cover } }] } })
      .where(eq(pages.id, id))
      .run();
    await boris.patch(`/api/pages/${id}`, { cover: null });
    expect((await boris.get(px.cover)).statusCode).toBe(200);
  });

  it("links Unsplash photos, as its rules ask, and tells Unsplash they were used", async () => {
    await boris.put("/api/admin/cover-search", { unsplashKey: "good-unsplash" });
    const ws = await boris.personalWorkspace();
    const id = await boris.createPage(ws, "Mer");
    const pick = (await boris.post(`/api/pages/${id}/cover/photo`, { source: "unsplash", id: "us1" })).json();
    expect(pick).toMatchObject({ copied: false, credit: { source: "unsplash", author: "Ansel Unsplash" } });
    expect(pick.cover).toBe(`${libs.url}/img/us1.png?ixid=1&w=2400&fit=max&q=80&fm=jpg`);
    await new Promise((r) => setTimeout(r, 50));
    expect(libs.calls).toContain("/unsplash/photos/us1/download?ixid=1 Client-ID good-unsplash");
  });

  it("refuses non-commercial licences, missing photos, files that aren't images, and pages one can't edit", async () => {
    const ws = await boris.personalWorkspace();
    const id = await boris.createPage(ws, "Page");
    expect((await boris.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "ov2" })).statusCode).toBe(403);
    expect((await boris.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "gone" })).statusCode).toBe(404);
    expect((await boris.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "../etc" })).statusCode).toBe(400);
    expect((await boris.post(`/api/pages/${id}/cover/import`, { url: `${libs.url}/img/not-image.png` })).statusCode).toBe(415);

    await boris.patch(`/api/pages/${id}`, { locked: true });
    expect((await boris.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "ov1" })).statusCode).toBe(423);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await alice.post(`/api/pages/${id}/cover/photo`, { source: "openverse", id: "ov1" })).statusCode).toBe(404);
  });

  it("copies a pasted link into the page's files", async () => {
    const ws = await boris.personalWorkspace();
    const id = await boris.createPage(ws, "Lien");
    const res = await boris.post(`/api/pages/${id}/cover/import`, { url: `${libs.url}/img/plage.png` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ copied: true, credit: null });
    expect((await boris.get(res.json().cover)).statusCode).toBe(200);
  });
});

describe("outside of tests", () => {
  it("never downloads from the local network", async () => {
    const real = await makeApp();
    try {
      const admin = await setupAdmin(real);
      const ws = await admin.personalWorkspace();
      const id = await admin.createPage(ws, "Page");
      expect((await admin.post(`/api/pages/${id}/cover/import`, { url: `${libs.url}/img/plage.png` })).statusCode).toBe(400);
    } finally {
      await real.close();
    }
  });
});

describe("desktop sync", () => {
  const base: SyncPage = {
    id: "p",
    workspaceId: "w",
    parentId: null,
    kind: "page",
    title: "T",
    icon: null,
    fullWidth: false,
    cover: "gradient:ocean",
    coverPosition: 50,
    coverCredit: null,
    position: 0,
    createdBy: null,
    createdAt: 0,
    deletedAt: null,
    deletedBy: null,
    props: null,
    template: false,
    defaultTemplateId: null,
    fieldClock: { cover: 1 },
    content: null,
  };
  const credit = { source: "openverse" as const, author: "J", authorUrl: null, url: "https://example.org/p" };

  it("brings the credit with the cover that wins", () => {
    const merged = mergePage(base, { ...base, cover: "/api/attachments/00000000-0000-0000-0000-000000000001", coverCredit: credit, fieldClock: { cover: 2 } });
    expect(merged?.coverCredit).toEqual(credit);
    // An older peer without credits: its new cover has none, the same cover keeps its own.
    const local = { ...base, coverCredit: credit };
    expect(mergePage(local, { ...base, cover: "gradient:dusk", coverCredit: undefined, fieldClock: { cover: 2 } })?.coverCredit).toBeNull();
    expect(mergePage(local, { ...base, coverCredit: undefined, fieldClock: { cover: 2 } })).not.toHaveProperty("coverCredit");
    // A cover that loses brings nothing.
    expect(mergePage(local, { ...base, cover: "gradient:dusk", coverCredit: null, fieldClock: { cover: 0, title: 5 } })).not.toHaveProperty("coverCredit");
  });
});
