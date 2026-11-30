import http from "node:http";
import type { AddressInfo } from "node:net";

/** Tiny stand-ins for Openverse, Unsplash and Pexels, serving their images too. */
export interface FakeLibraries {
  url: string;
  endpoints: { openverse: string; unsplash: string; pexels: string };
  /** Requests received, as "path?query" (with the Authorization header after a space when there is one). */
  calls: string[];
  close: () => Promise<void>;
}

export const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

export async function startFakeLibraries(): Promise<FakeLibraries> {
  const calls: string[] = [];
  let base = "";

  const openverse = (id: string, license: string) => ({
    id,
    title: `Mer ${id}`,
    url: `${base}/img/${id}.png`,
    thumbnail: `${base}/img/${id}-thumb.png`,
    creator: "Jeanne Photo",
    creator_url: "https://example.org/jeanne",
    license,
    license_version: "2.0",
    license_url: `https://creativecommons.org/licenses/${license}/2.0/`,
    foreign_landing_url: `https://example.org/photos/${id}`,
    width: 1600,
    height: 900,
  });
  const unsplash = (id: string) => ({
    id,
    width: 4000,
    height: 2500,
    alt_description: "a calm sea",
    urls: { raw: `${base}/img/${id}.png?ixid=1`, small: `${base}/img/${id}-small.png` },
    links: { html: `https://unsplash.example/photos/${id}`, download_location: `${base}/unsplash/photos/${id}/download?ixid=1` },
    user: { name: "Ansel Unsplash", username: "ansel", links: { html: "https://unsplash.example/@ansel" } },
  });
  const pexels = (id: number) => ({
    id,
    width: 3000,
    height: 2000,
    url: `https://pexels.example/photo/${id}`,
    photographer: "Paula Pexels",
    photographer_url: "https://pexels.example/@paula",
    alt: "waves",
    src: { large2x: `${base}/img/p${id}.png`, medium: `${base}/img/p${id}-m.png` },
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    calls.push(`${url.pathname}${url.search}${req.headers.authorization ? ` ${req.headers.authorization}` : ""}`);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const p = url.pathname;
    if (p.startsWith("/img/")) {
      if (p.includes("not-image")) {
        res.writeHead(200, { "content-type": "image/png" });
        return res.end("<html>nope</html>");
      }
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(PNG);
    }
    if (p === "/openverse/v1/images/") {
      const all = [openverse("ov1", "by"), openverse("ov2", "by-nc"), openverse("ov3", "by-sa")];
      const results = url.searchParams.get("license_type") === "commercial" ? all.filter((r) => !r.license.includes("nc")) : all;
      return json(200, { result_count: results.length, page_count: 2, results });
    }
    const ov = /^\/openverse\/v1\/images\/([\w-]+)\/$/.exec(p);
    if (ov) return ov[1] === "gone" ? json(404, { detail: "Not found" }) : json(200, openverse(ov[1]!, ov[1] === "ov2" ? "by-nc" : "by"));

    if (p.startsWith("/unsplash/")) {
      if (req.headers.authorization !== "Client-ID good-unsplash") return json(401, { errors: ["OAuth error: The access token is invalid"] });
      if (p === "/unsplash/search/photos") return json(200, { total: 2, total_pages: 1, results: [unsplash("us1"), unsplash("us2")] });
      if (/\/download$/.test(p)) return json(200, { url: "ok" });
      const one = /^\/unsplash\/photos\/([\w-]+)$/.exec(p);
      if (one) return json(200, unsplash(one[1]!));
    }
    if (p.startsWith("/pexels/")) {
      if (req.headers.authorization !== "good-pexels") return json(401, { error: "bad key" });
      if (p === "/pexels/v1/search")
        return json(200, { page: 1, per_page: 24, total_results: 1, photos: [pexels(42)], next_page: `${base}/pexels/v1/search?page=2` });
      const one = /^\/pexels\/v1\/photos\/(\d+)$/.exec(p);
      if (one) return json(200, pexels(Number(one[1])));
    }
    json(404, { error: "not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url: base,
    endpoints: { openverse: `${base}/openverse`, unsplash: `${base}/unsplash`, pexels: `${base}/pexels` },
    calls,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
