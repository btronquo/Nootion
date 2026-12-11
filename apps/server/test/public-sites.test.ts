import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { pages } from "../src/db/schema.js";

let app: FastifyInstance;
let boris: Client;
let anon: Client;

const INDEX = `<!doctype html><html><head><title>Nootion</title><link rel="icon" href="/favicon.svg" /></head><body><div id="root"></div></body></html>`;

beforeEach(async () => {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "nootion-web-"));
  fs.writeFileSync(path.join(webDir, "index.html"), INDEX);
  app = await makeApp(undefined, { WEB_DIR: webDir });
  boris = await setupAdmin(app);
  anon = new Client(app);
});

/** Writes a page's text as the editor would save it (the search index follows). */
function setText(pageId: string, text: string) {
  const json = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
  app.db.update(pages).set({ contentJson: json, contentText: text }).where(eq(pages.id, pageId)).run();
}

const upload = async (pageId: string, type = "image/png") => {
  const boundary = "----nootion";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="share.png"\r\nContent-Type: ${type}\r\n\r\n`),
    Buffer.from("89504e470d0a1a0a", "hex"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  return res.json().attachment as { id: string };
};

async function publishedDocs() {
  const ws = await boris.personalWorkspace();
  const home = await boris.createPage(ws, "Documentation");
  const install = await boris.createPage(ws, "Installation", home);
  const backup = await boris.createPage(ws, "Sauvegardes", home);
  const secret = await boris.createPage(ws, "Notes privées");
  setText(install, "Lancez le conteneur Docker avec le volume de données.");
  setText(backup, "Copiez le dossier de données chaque nuit.");
  setText(secret, "Le conteneur Docker de production a pour mot de passe hunter2.");
  const link = (await boris.put(`/api/pages/${home}/public-link`, { includeSubpages: false })).json().link;
  return { ws, home, install, backup, secret, link };
}

describe("mini-sites", () => {
  it("are off until asked for: a public link stays a plain page, without a search", async () => {
    const { home, link } = await publishedDocs();
    expect(link.site).toMatchObject({ enabled: false, title: null, domain: null, url: `http://localhost:3000/p/${link.token}` });
    const res = await boris.get(`/api/pages/${home}/public-link`);
    expect(res.json().sitePolicy).toEqual({ sites: true, domains: true });
    expect((await anon.get(`/api/public/${link.token}`)).json().site).toBeNull();
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(404);
  });

  it("publish the page and its subpages with a title, a description, a colour and a search box", async () => {
    const { home, install, link } = await publishedDocs();
    const res = await boris.put(`/api/pages/${home}/public-link/site`, {
      enabled: true,
      title: "  Guide de Nootion ",
      description: "Tout pour installer et sauvegarder.",
      accent: "#E11D48",
    });
    expect(res.statusCode).toBe(200);
    // A site is the page with its subpages.
    expect(res.json().link).toMatchObject({ includeSubpages: true, site: { enabled: true, title: "Guide de Nootion", accent: "#e11d48" } });

    const site = (await anon.get(`/api/public/${link.token}`)).json();
    expect(site.site).toMatchObject({ title: "Guide de Nootion", description: "Tout pour installer et sauvegarder.", accent: "#e11d48", domain: null });
    expect(site.site.brand.name).toBe("Nootion");
    expect(site.pages.map((p: { title: string }) => p.title).sort()).toEqual(["Installation", "Sauvegardes"]);

    // The search finds the words in the site's pages, never in other pages.
    const found = (await anon.get(`/api/public/${link.token}/search?q=docker`)).json().results;
    expect(found.map((r: { id: string }) => r.id)).toEqual([install]);
    expect(found[0].snippet).toContain("\u0001Docker\u0002");
    expect((await anon.get(`/api/public/${link.token}/search?q=hunter2`)).json().results).toEqual([]);
    // Unfinished last word, accents left out.
    expect((await anon.get(`/api/public/${link.token}/search?q=donnees%20sauv`)).json().results.map((r: { title: string }) => r.title)).toEqual([
      "Sauvegardes",
    ]);
    expect((await anon.get(`/api/public/${link.token}/search?q=`)).json().results).toEqual([]);

    // Empty texts go back to the defaults.
    const cleared = (await boris.put(`/api/pages/${home}/public-link/site`, { title: "", accent: null })).json().link.site;
    expect(cleared).toMatchObject({ title: null, accent: null });
    expect((await anon.get(`/api/public/${link.token}`)).json().site.title).toBe("Documentation");
  });

  it("keep their password: the search asks for it too", async () => {
    const { home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    await boris.put(`/api/pages/${home}/public-link`, { password: "sésame-1234" });
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(401);
  });

  it("take an image of the page for previews, or its cover", async () => {
    const { ws, home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    const cover = await upload(home);
    await boris.patch(`/api/pages/${home}`, { cover: `/api/attachments/${cover.id}` });
    let site = (await boris.get(`/api/pages/${home}/public-link`)).json().link.site;
    expect(site.imageUrl).toBe(`/api/public/${link.token}/attachments/${cover.id}`);

    const image = await upload(home);
    site = (await boris.put(`/api/pages/${home}/public-link/site`, { imageId: image.id })).json().link.site;
    expect(site).toMatchObject({ imageId: image.id, imageUrl: `/api/public/${link.token}/attachments/${image.id}` });
    expect((await anon.get(site.imageUrl)).statusCode).toBe(200);

    // Only an image attached to the published page itself.
    const other = await boris.createPage(ws, "Ailleurs");
    const elsewhere = await upload(other);
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { imageId: elsewhere.id })).json().error).toBe("bad_image");
    const text = await upload(home, "text/plain");
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { imageId: text.id })).statusCode).toBe(400);
  });

  it("can have a domain of their own, which serves the site with its preview tags", async () => {
    const { ws, home, install, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true, description: "Le guide <officiel>" });
    for (const bad of ["pas un domaine", "localhost", "localhost:3000", "docs.example.org:8080"]) {
      expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: bad })).json().error).toBe("bad_domain");
    }
    const set = (await boris.put(`/api/pages/${home}/public-link/site`, { domain: "https://Docs.Example.org/guide" })).json().link.site;
    expect(set).toMatchObject({ domain: "docs.example.org", url: "http://docs.example.org" });

    // One domain, one site.
    const other = await boris.createPage(ws, "Blog");
    await boris.put(`/api/pages/${other}/public-link`, {});
    const taken = await boris.put(`/api/pages/${other}/public-link/site`, { enabled: true, domain: "docs.example.org" });
    expect(taken.statusCode).toBe(409);

    const home$ = await app.inject({ method: "GET", url: "/", headers: { host: "docs.example.org" } });
    expect(home$.body).toContain(`<meta name="nootion-site" content="{&quot;token&quot;:&quot;${link.token}&quot;}" />`);
    expect(home$.body).toContain("<title>Documentation</title>");
    expect(home$.body).toContain('<meta property="og:description" content="Le guide &lt;officiel&gt;" />');
    const sub = await app.inject({ method: "GET", url: `/${install}`, headers: { host: "docs.example.org" } });
    expect(sub.body).toContain("<title>Installation · Documentation</title>");
    // The server's own address shows the app, without the site.
    const own = await app.inject({ method: "GET", url: "/", headers: { host: "localhost:3000" } });
    expect(own.body).not.toContain("nootion-site");
    // The public link gets the same preview.
    const viaLink = await app.inject({ method: "GET", url: `/p/${link.token}/${install}` });
    expect(viaLink.body).toContain("<title>Installation · Documentation</title>");
    expect(viaLink.body).not.toContain("nootion-site");

    // Behind a password, previews say nothing but the site's name.
    await boris.put(`/api/pages/${home}/public-link`, { password: "sésame-1234" });
    const locked = await app.inject({ method: "GET", url: `/${install}`, headers: { host: "docs.example.org" } });
    expect(locked.body).toContain("<title>Documentation</title>");
    expect(locked.body).not.toContain("og:description");

    // Without domains, the domain is kept but serves nothing.
    await boris.put("/api/admin/settings", { siteDomains: false });
    expect((await app.inject({ method: "GET", url: "/", headers: { host: "docs.example.org" } })).body).not.toContain("nootion-site");
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: "wiki.example.org" })).statusCode).toBe(403);
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: null })).json().link.site.domain).toBeNull();
  });

  it("can be turned off by administrators, and are listed for them", async () => {
    const { home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true, title: "Guide" });
    const list = (await boris.get("/api/admin/sites")).json().sites;
    expect(list).toEqual([
      { pageId: home, title: "Guide", icon: null, url: `http://localhost:3000/p/${link.token}`, domain: null, hasPassword: false, expired: false },
    ]);
    expect((await anon.get("/api/admin/sites")).statusCode).toBe(401);

    await boris.put("/api/admin/settings", { publicSites: false });
    // The link keeps working, as a plain public page.
    expect((await anon.get(`/api/public/${link.token}`)).json().site).toBeNull();
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(404);
    expect((await boris.get(`/api/pages/${home}/public-link`)).json().sitePolicy).toEqual({ sites: false, domains: false });
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true })).json().error).toBe("sites_off");
    // It can still be turned off.
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { enabled: false })).json().link.site.enabled).toBe(false);
  });

  it("are changed only by people with full access to the page", async () => {
    const { home } = await publishedDocs();
    expect((await anon.put(`/api/pages/${home}/public-link/site`, { enabled: true })).statusCode).toBe(401);
  });
});
