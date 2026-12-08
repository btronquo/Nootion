import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import type { AddressInfo } from "node:net";

/**
 * A CalDAV server for the tests: a small fake by default, or a real Radicale when CALDAV_RADICALE is set to a Python
 * that has it installed (`pip install radicale`, then `CALDAV_RADICALE=python3 pnpm test caldav`). Either way the
 * requests go through a proxy that logs them.
 */
export interface CalServer {
  /** The server's root address. */
  url: string;
  username: string;
  password: string;
  /** The "Famille" calendar's address. */
  calendarUrl: string;
  /** Requests received, as "METHOD path". */
  calls: string[];
  /** Adds or changes an event as if someone did it in another app. */
  put: (name: string, ics: string) => Promise<void>;
  /** Deletes an event as if someone did it in another app. */
  remove: (name: string) => Promise<void>;
  /** The calendar's events: [{ name, ics }]. */
  events: () => Promise<{ name: string; ics: string }[]>;
  /** Changes the account's password (the next requests are refused). */
  setPassword: (password: string) => void;
  close: () => Promise<void>;
}

const USER = "boris";

export async function startCalDav(): Promise<CalServer> {
  const python = process.env.CALDAV_RADICALE;
  const backend = python ? await startRadicale(python) : await startFake();
  const calls: string[] = [];
  let password = backend.password;
  // The logging proxy, which also checks the password (so a test can change it).
  const proxy = http.createServer((req, res) => {
    calls.push(`${req.method} ${decodeURIComponent((req.url ?? "").split("?")[0]!)}`);
    const auth = Buffer.from(String(req.headers.authorization ?? "").replace(/^Basic /, ""), "base64").toString();
    const headers = { ...req.headers };
    if (auth === `${USER}:${password}`) headers.authorization = `Basic ${Buffer.from(`${USER}:${backend.password}`).toString("base64")}`;
    else if (req.headers.authorization) headers.authorization = `Basic ${Buffer.from(`${USER}:wrong-password`).toString("base64")}`;
    const fwd = http.request(`${backend.url}${req.url}`, { method: req.method, headers }, (up) => {
      const out = { ...up.headers };
      if (typeof out.location === "string") out.location = out.location.replace(backend.url, url);
      res.writeHead(up.statusCode ?? 500, out);
      up.pipe(res);
    });
    req.pipe(fwd);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  const auth = () => ({ authorization: `Basic ${Buffer.from(`${USER}:${backend.password}`).toString("base64")}` });
  const calendarPath = `/${USER}/famille/`;
  return {
    url,
    username: USER,
    password: backend.password,
    calendarUrl: `${url}${calendarPath}`,
    calls,
    put: async (name, ics) => {
      const res = await fetch(`${backend.url}${calendarPath}${name}`, { method: "PUT", headers: { ...auth(), "content-type": "text/calendar" }, body: ics });
      if (!res.ok) throw new Error(`PUT ${name}: ${res.status} ${await res.text()}`);
    },
    remove: async (name) => {
      const res = await fetch(`${backend.url}${calendarPath}${name}`, { method: "DELETE", headers: auth() });
      if (!res.ok) throw new Error(`DELETE ${name}: ${res.status}`);
    },
    events: () => backend.events(calendarPath),
    setPassword: (p) => (password = p),
    close: async () => {
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
      await backend.close();
    },
  };
}

interface Backend {
  url: string;
  password: string;
  events: (calendarPath: string) => Promise<{ name: string; ics: string }[]>;
  close: () => Promise<void>;
}

// --- A real Radicale -----------------------------------------------------------------------------

async function startRadicale(python: string): Promise<Backend> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicale-"));
  const password = "radicale-secret";
  fs.writeFileSync(path.join(dir, "users"), `${USER}:${password}\n`);
  const port = await freePort();
  fs.writeFileSync(
    path.join(dir, "config"),
    `[server]\nhosts = 127.0.0.1:${port}\n[auth]\ntype = htpasswd\nhtpasswd_filename = ${dir}/users\nhtpasswd_encryption = plain\n` +
      `[storage]\nfilesystem_folder = ${dir}/collections\n[logging]\nlevel = warning\n`,
  );
  const child: ChildProcess = spawn(python, ["-m", "radicale", "--config", path.join(dir, "config")], { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  const auth = { authorization: `Basic ${Buffer.from(`${USER}:${password}`).toString("base64")}` };
  for (let i = 0; ; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      if (i > 100) throw new Error("Radicale didn't start");
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const mk = await fetch(`${url}/${USER}/famille/`, {
    method: "MKCALENDAR",
    headers: { ...auth, "content-type": "application/xml" },
    body: `<?xml version="1.0"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:set><d:prop><d:displayname>Famille</d:displayname><a:calendar-color>#7986cbff</a:calendar-color><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:set></c:mkcalendar>`,
  });
  if (mk.status !== 201) throw new Error(`MKCALENDAR: ${mk.status}`);
  // A task list, which isn't offered.
  await fetch(`${url}/${USER}/taches/`, {
    method: "MKCALENDAR",
    headers: { ...auth, "content-type": "application/xml" },
    body: `<?xml version="1.0"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:set><d:prop><d:displayname>Tâches</d:displayname><c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set></d:prop></d:set></c:mkcalendar>`,
  });
  return {
    url,
    password,
    events: async (calendarPath) => {
      const res = await fetch(`${url}${calendarPath}`, {
        method: "REPORT",
        headers: { ...auth, depth: "1", "content-type": "application/xml" },
        body: `<?xml version="1.0"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"/></c:filter></c:calendar-query>`,
      });
      const xml = await res.text();
      return [...xml.matchAll(/<(?:\w+:)?response>([\s\S]*?)<\/(?:\w+:)?response>/g)].map(([, r]) => ({
        name: decodeURIComponent(/<(?:\w+:)?href>([^<]+)</.exec(r!)![1]!.split("/").pop()!),
        ics: unescapeXml(/<(?:\w+:)?calendar-data[^>]*>([\s\S]*?)<\//.exec(r!)?.[1] ?? ""),
      }));
    },
    close: async () => {
      child.kill();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#13;/g, "\r")
    .replace(/&amp;/g, "&");

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = http.createServer().listen(0, "127.0.0.1", () => {
      const port = (s.address() as AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

// --- A small fake ----------------------------------------------------------------------------------

/**
 * Just enough of CalDAV for the plugin: the principal and calendar home (and /.well-known/caldav), PROPFIND of the
 * calendars and of their events' ETags, calendar-multiget, and GET, PUT (If-Match, If-None-Match) and DELETE of events.
 * Answers use other namespace prefixes than the plugin's, as servers do.
 */
async function startFake(): Promise<Backend> {
  const password = "fake-secret";
  const calendars: Record<string, { name: string; comp: string; ctag: number; events: Map<string, { ics: string; etag: string }> }> = {
    famille: { name: "Famille", comp: "VEVENT", ctag: 1, events: new Map() },
    taches: { name: "Tâches", comp: "VTODO", ctag: 1, events: new Map() },
  };
  let n = 0;
  const response = (href: string, props: string) =>
    `<D:response><D:href>${href}</D:href><D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  const multistatus = (body: string) =>
    `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:CS="http://calendarserver.org/ns/" xmlns:IC="http://apple.com/ns/ical/">${body}</D:multistatus>`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      const p = decodeURIComponent(url.pathname);
      const send = (status: number, text = "", headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": text.startsWith("<?xml") ? "application/xml; charset=utf-8" : "text/plain", ...headers });
        res.end(text);
      };
      if (req.headers.authorization !== `Basic ${Buffer.from(`${USER}:${password}`).toString("base64")}`)
        return send(401, "", { "www-authenticate": 'Basic realm="fake"' });
      if (p === "/.well-known/caldav") return send(301, "", { location: "/dav/" });
      const depth = String(req.headers.depth ?? "0");
      // Paths: /dav/ (root), /dav/principals/boris/, /boris/ (home), /boris/<calendar>/, /boris/<calendar>/<event>.
      if (req.method === "PROPFIND") {
        if (p === "/dav/" || p === "/")
          return send(207, multistatus(response(p, `<D:current-user-principal><D:href>/dav/principals/${USER}/</D:href></D:current-user-principal>`)));
        if (p === `/dav/principals/${USER}/`)
          return send(207, multistatus(response(p, `<C:calendar-home-set><D:href>/${USER}/</D:href></C:calendar-home-set>`)));
        if (p === `/${USER}/`) {
          let out = response(p, "<D:resourcetype><D:collection/></D:resourcetype>");
          if (depth === "1") {
            for (const [id, c] of Object.entries(calendars)) {
              out += response(
                `/${USER}/${id}/`,
                `<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>${esc(c.name)}</D:displayname>` +
                  `<D:current-user-privilege-set><D:privilege><D:read/></D:privilege><D:privilege><D:write/></D:privilege></D:current-user-privilege-set>` +
                  `<C:supported-calendar-component-set><C:comp name="${c.comp}"/></C:supported-calendar-component-set>` +
                  `<IC:calendar-color>#7986cbff</IC:calendar-color>`,
              );
            }
          }
          return send(207, multistatus(out));
        }
      }
      const cm = /^\/([\w-]+)\/([\w-]+)\/([^/]*)$/.exec(p);
      const cal = cm && cm[1] === USER ? calendars[cm[2]!] : undefined;
      if (!cal) return send(404);
      const name = cm![3]!;
      if (req.method === "PROPFIND" && !name) {
        let out = response(p, `<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><CS:getctag>"c${cal.ctag}"</CS:getctag>`);
        if (depth === "1")
          for (const [k, e] of cal.events) out += response(`${p}${encodeURIComponent(k)}`, `<D:getetag>${esc(e.etag)}</D:getetag><D:resourcetype/>`);
        return send(207, multistatus(out));
      }
      if (req.method === "REPORT" && !name) {
        const hrefs = [...body.matchAll(/<(?:\w+:)?href>([^<]+)</g)].map((x) => decodeURIComponent(x[1]!));
        let out = "";
        for (const h of hrefs) {
          const e = cal.events.get(h.split("/").pop()!);
          if (e) out += response(h, `<D:getetag>${esc(e.etag)}</D:getetag><C:calendar-data>${esc(e.ics)}</C:calendar-data>`);
        }
        return send(207, multistatus(out));
      }
      const e = cal.events.get(name);
      if (req.method === "GET") return e ? send(200, e.ics, { etag: e.etag, "content-type": "text/calendar" }) : send(404);
      if (req.method === "PUT") {
        if (req.headers["if-none-match"] === "*" && e) return send(412);
        if (req.headers["if-match"] && req.headers["if-match"] !== e?.etag) return send(412);
        const etag = `"e${++n}"`;
        cal.events.set(name, { ics: body, etag });
        cal.ctag++;
        return send(e ? 204 : 201, "", { etag });
      }
      if (req.method === "DELETE") {
        if (!e) return send(404);
        cal.events.delete(name);
        cal.ctag++;
        return send(204);
      }
      send(405);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    password,
    events: async () => [...calendars.famille!.events].map(([name, e]) => ({ name, ics: e.ics })),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
