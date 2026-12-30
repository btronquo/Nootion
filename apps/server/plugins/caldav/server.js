// "caldav" plugin, server side: each person connects an account of a CalDAV server (RFC 4791: Radicale, Nextcloud,
// Baïkal, iCloud, Fastmail…), then syncs a database's date column with one of its calendars, both ways. Every minute:
// events changed in the calendar are read (the calendar's ctag or sync-token says whether anything changed, each
// event's ETag says which), then rows that changed in Nootion are written as iCalendar events. When both sides
// changed, the latest change wins.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const TIMEOUT_MS = 20000;
const EVERY_MS = 60 * 1000;
/** How much of an answer is read: a calendar of a few thousand events. */
const MAX_BYTES = 50 * 1024 * 1024;
/** Events fetched per calendar-multiget request. */
const BATCH = 50;

const TEXTS = {
  en: {
    notConnected: "Connect your CalDAV account first.",
    badUrl: "Type the address of a CalDAV server, starting with https:// (or http://).",
    badLogin: "The server refused this user name or password.",
    noCalendars: "No calendar found at this address. Try the address of your calendars given by your server's documentation.",
    private: "This address is on the server's local network, which the administrator hasn't allowed.",
    refused: "The CalDAV server refused the request ({status}).",
    unreachable: "The CalDAV server can't be reached: {error}",
    noSync: "This sync no longer exists.",
    noCalendar: "This calendar no longer exists, or isn't yours any more.",
    notOwner: "Only {name}, who set up this sync, can change it.",
    notDate: "Choose a date column.",
    badTimeZone: "Choose a time zone.",
    needEditor: "You need to be able to edit the database.",
    revoked: "The CalDAV server refuses {name}'s login: they have to connect their account again.",
    link: "Open in Nootion",
  },
  fr: {
    notConnected: "Connectez d'abord votre compte CalDAV.",
    badUrl: "Indiquez l'adresse d'un serveur CalDAV, qui commence par https:// (ou http://).",
    badLogin: "Le serveur a refusé ce nom d'utilisateur ou ce mot de passe.",
    noCalendars: "Aucun agenda trouvé à cette adresse. Essayez l'adresse de vos agendas donnée par la documentation de votre serveur.",
    private: "Cette adresse est sur le réseau local du serveur, ce que l'administrateur n'a pas autorisé.",
    refused: "Le serveur CalDAV a refusé la demande ({status}).",
    unreachable: "Impossible de joindre le serveur CalDAV : {error}",
    noSync: "Cette synchronisation n'existe plus.",
    noCalendar: "Cet agenda n'existe plus, ou n'est plus à vous.",
    notOwner: "Seul(e) {name}, qui a mis en place cette synchronisation, peut la modifier.",
    notDate: "Choisissez une colonne de type date.",
    badTimeZone: "Choisissez un fuseau horaire.",
    needEditor: "Il faut pouvoir modifier la base de données.",
    revoked: "Le serveur CalDAV refuse la connexion de {name} : il faut reconnecter le compte.",
    link: "Ouvrir dans Nootion",
  },
  ru: {
    notConnected: "Сначала подключите свою учётную запись CalDAV.",
    badUrl: "Укажите адрес сервера CalDAV, начинающийся с https:// (или http://).",
    badLogin: "Сервер отклонил это имя пользователя или пароль.",
    noCalendars: "По этому адресу календари не найдены. Попробуйте адрес календарей из документации вашего сервера.",
    private: "Этот адрес находится в локальной сети сервера, а администратор это не разрешил.",
    refused: "Сервер CalDAV отклонил запрос ({status}).",
    unreachable: "Не удаётся связаться с сервером CalDAV: {error}",
    noSync: "Этой синхронизации больше нет.",
    noCalendar: "Этого календаря больше нет, или он больше не ваш.",
    notOwner: "Эту синхронизацию может изменить только {name}, кто её настроил.",
    notDate: "Выберите столбец даты.",
    badTimeZone: "Выберите часовой пояс.",
    needEditor: "Нужно право редактировать базу данных.",
    revoked: "Сервер CalDAV отклоняет вход {name}: нужно снова подключить учётную запись.",
    link: "Открыть в Nootion",
  },
};

export function activate(nootion) {
  // The administrator's server, used by everyone; without one, each person types theirs.
  const fixedUrl = cleanUrl(nootion.settings.url);
  const allowPrivate = !!fixedUrl || !!nootion.settings.allowPrivate;
  const lang = () => TEXTS[nootion.locale()] ?? TEXTS.en;
  const text = (key, vars = {}) => lang()[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const fail = (status, code, key, vars) => new nootion.HttpError(status, code, text(key, vars));

  /** The user's account, when connected to the server they may use now. */
  const accountOf = (userId) => {
    const acc = nootion.userSecrets.get(userId);
    if (!acc?.homeUrl) return null;
    if (fixedUrl && acc.serverUrl !== fixedUrl) return null;
    return acc;
  };
  const describeAccount = (acc) => `${acc.username} · ${new URL(acc.serverUrl).host}`;

  // --- Syncs, kept in a file of the plugin's folder ------------------------------------------------

  const file = path.join(nootion.dataDir, "syncs.json");
  /** @type {Record<string, any>} */
  let syncs = {};
  try {
    syncs = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    syncs = {};
  }
  const save = () => {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(syncs));
    fs.renameSync(`${file}.tmp`, file);
  };

  // --- CalDAV ------------------------------------------------------------------------------------

  /**
   * A request to the CalDAV server with the account's login. Redirections are followed (each address is checked
   * against the local network, unless allowed). Network errors become errors in the user's language.
   */
  async function dav(acc, method, url, { headers = {}, body, depth } = {}) {
    let res;
    try {
      res = await nootion.net.request(url, {
        method,
        headers: {
          authorization: `Basic ${Buffer.from(`${acc.username}:${acc.password}`).toString("base64")}`,
          "user-agent": "Nootion",
          ...(depth !== undefined ? { depth: String(depth) } : {}),
          ...(body !== undefined && !headers["content-type"] ? { "content-type": "application/xml; charset=utf-8" } : {}),
          ...headers,
        },
        body,
        timeoutMs: TIMEOUT_MS,
        maxRedirects: 3,
        maxBytes: MAX_BYTES,
        allowPrivate,
      });
    } catch (e) {
      if (e?.message === "local network address refused") throw fail(400, "caldav_private", "private");
      throw fail(502, "caldav_unreachable", "unreachable", { error: e?.code ?? e?.message ?? String(e) });
    }
    if (res.status === 401 || res.status === 403) {
      const err = fail(409, "caldav_not_connected", "notConnected");
      err.login = true;
      throw err;
    }
    return res;
  }

  /** PROPFIND, as a multistatus: [{ href, url, props }]. */
  async function propfind(acc, url, depth, props) {
    const res = await dav(acc, "PROPFIND", url, { depth, body: propfindBody(props) });
    if (res.status === 404) return null;
    if (res.status !== 207) throw fail(502, "caldav_refused", "refused", { status: res.status });
    return parseMultistatus(res.body.toString("utf8"), res.url);
  }

  /** Finds where the account's calendars are: the principal, then its calendar home. */
  async function discover(acc) {
    const tryAt = async (url) => {
      const found = await propfind(acc, url, 0, ["d:current-user-principal", "c:calendar-home-set", "d:resourcetype"]).catch((e) => {
        if (e.login || e.code === "caldav_private") throw e;
        return null;
      });
      return found?.[0] ?? null;
    };
    let at = await tryAt(acc.serverUrl);
    if (!at?.props["current-user-principal"] && !at?.props["calendar-home-set"]) {
      const wellKnown = await tryAt(new URL("/.well-known/caldav", acc.serverUrl).href);
      if (wellKnown) at = wellKnown;
    }
    if (!at) throw fail(400, "caldav_no_calendars", "noCalendars");
    // The address may already be the calendar home, or one calendar.
    let homeUrl = hrefIn(at.props["calendar-home-set"], at.url);
    const principalUrl = hrefIn(at.props["current-user-principal"], at.url);
    if (!homeUrl && principalUrl) {
      const principal = (await propfind(acc, principalUrl, 0, ["c:calendar-home-set"]))?.[0];
      homeUrl = hrefIn(principal?.props["calendar-home-set"], principal?.url ?? principalUrl);
    }
    if (!homeUrl) homeUrl = /<[\w-]*:?calendar(?=[\s/>])/.test(at.props.resourcetype ?? "") ? new URL(".", at.url).href : at.url;
    return homeUrl;
  }

  /** The calendars of the account where events can be written. */
  async function calendarsOf(acc) {
    const list = await propfind(acc, acc.homeUrl, 1, [
      "d:resourcetype",
      "d:displayname",
      "d:current-user-privilege-set",
      "c:supported-calendar-component-set",
      "c:calendar-timezone",
      "a:calendar-color",
    ]);
    if (!list) throw fail(400, "caldav_no_calendars", "noCalendars");
    return list
      .filter((r) => /<[\w-]*:?calendar(?=[\s/>])/.test(r.props.resourcetype ?? ""))
      .filter((r) => !r.props["supported-calendar-component-set"] || /name\s*=\s*["']VEVENT["']/i.test(r.props["supported-calendar-component-set"]))
      .filter((r) => !r.props["current-user-privilege-set"] || /<[\w-]*:?(write|write-content|all)(?=[\s/>])/.test(r.props["current-user-privilege-set"]))
      .map((r) => ({
        id: r.url,
        name: xmlText(r.props.displayname) || decodeURIComponent(new URL(r.url).pathname.split("/").filter(Boolean).pop() ?? r.url),
        color: (xmlText(r.props["calendar-color"]) || "").slice(0, 7) || null,
        timeZone: tzidOf(xmlText(r.props["calendar-timezone"])),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // --- Account ---------------------------------------------------------------------------------

  nootion.route("GET", "/status", ({ user }) => {
    const acc = accountOf(user.id);
    return { connected: !!acc, account: acc ? describeAccount(acc) : null, fixedUrl, allowPrivate };
  });

  nootion.route("POST", "/account", async ({ user, body }) => {
    const serverUrl = fixedUrl ?? cleanUrl(body?.url);
    if (!serverUrl) throw fail(400, "caldav_bad_url", "badUrl");
    const username = String(body?.username ?? "").trim();
    const password = String(body?.password ?? "");
    if (!username || !password || username.length > 200 || password.length > 500) throw fail(400, "caldav_bad_login", "badLogin");
    const acc = { serverUrl, username, password };
    try {
      acc.homeUrl = await discover(acc);
      await calendarsOf(acc);
    } catch (e) {
      throw e.login ? fail(400, "caldav_bad_login", "badLogin") : e;
    }
    // Another account than before: the syncs made with the old one stop.
    const before = nootion.userSecrets.get(user.id);
    if (before && (before.serverUrl !== serverUrl || before.username !== username)) dropSyncsOf(user.id);
    nootion.userSecrets.set(user.id, acc);
    return { connected: true, account: describeAccount(acc) };
  });

  function dropSyncsOf(userId) {
    for (const s of Object.values(syncs)) if (s.userId === userId) delete syncs[s.id];
    save();
  }

  function disconnect(userId) {
    nootion.userSecrets.delete(userId);
    dropSyncsOf(userId);
  }

  nootion.route("DELETE", "/account", ({ user }) => {
    disconnect(user.id);
    return { connected: false };
  });

  // Listed in "My account › Connected services".
  nootion.connectedAccount({
    describe: (userId) => {
      const acc = accountOf(userId);
      return acc ? describeAccount(acc) : null;
    },
    disconnect,
  });

  const needAccount = (userId) => {
    const acc = accountOf(userId);
    if (!acc) throw fail(409, "caldav_not_connected", "notConnected");
    return acc;
  };

  nootion.route("GET", "/calendars", async ({ user }) => ({ calendars: await calendarsOf(needAccount(user.id)) }));

  // --- Syncs -----------------------------------------------------------------------------------

  const canView = (userId, s) => !!nootion.pages.role(userId, s.databaseId);
  const findSync = (id) => {
    const s = syncs[id];
    if (!s) throw fail(404, "not_found", "noSync");
    return s;
  };
  const describe = (s, userId) => ({
    id: s.id,
    databaseId: s.databaseId,
    databaseTitle: s.databaseTitle,
    propertyName: s.propertyName,
    calendarName: s.calendarName,
    timeZone: s.timeZone,
    ownerName: s.ownerName,
    mine: s.userId === userId,
    lastSync: s.lastSync,
    error: s.error,
    events: Object.keys(s.links).length,
  });

  nootion.route("POST", "/syncs", async ({ user, body }) => {
    const acc = needAccount(user.id);
    const databaseId = String(body?.databaseId ?? "");
    const propertyId = String(body?.propertyId ?? "");
    const calendarId = String(body?.calendarId ?? "");
    const timeZone = String(body?.timeZone ?? "");
    if (!validTimeZone(timeZone)) throw fail(400, "bad_time_zone", "badTimeZone");
    const { database } = await nootion.request(user.id, "GET", `/databases/${encodeURIComponent(databaseId)}`);
    if (database.role !== "editor" && database.role !== "full") throw fail(403, "forbidden", "needEditor");
    const prop = database.properties.find((p) => p.id === propertyId);
    if (prop?.type !== "date") throw fail(400, "bad_property", "notDate");
    // Only one of the account's own calendars.
    const calendar = (await calendarsOf(acc)).find((c) => c.id === calendarId);
    if (!calendar) throw fail(404, "not_found", "noCalendar");
    const s = {
      id: randomUUID(),
      userId: user.id,
      ownerName: user.name,
      account: `${acc.serverUrl} ${acc.username}`,
      databaseId,
      databaseTitle: database.title,
      propertyId,
      propertyName: prop.name,
      calendarUrl: calendar.id,
      calendarName: calendar.name,
      timeZone,
      ctag: null,
      etags: {},
      lastSync: null,
      error: null,
      links: {},
    };
    syncs[s.id] = s;
    save();
    await run(s);
    return { sync: describe(s, user.id) };
  });

  nootion.route("GET", "/syncs/:id", ({ user, params }) => {
    const s = findSync(params.id);
    if (!canView(user.id, s)) throw fail(404, "not_found", "noSync");
    return { sync: describe(s, user.id) };
  });

  nootion.route("POST", "/syncs/:id/run", async ({ user, params }) => {
    const s = findSync(params.id);
    if (!canView(user.id, s)) throw fail(404, "not_found", "noSync");
    await run(s);
    return { sync: describe(s, user.id) };
  });

  nootion.route("DELETE", "/syncs/:id", ({ user, params }) => {
    const s = findSync(params.id);
    if (s.userId !== user.id && user.role !== "admin") throw fail(403, "forbidden", "notOwner", { name: s.ownerName });
    delete syncs[s.id];
    save();
    return { ok: true };
  });

  // --- Syncing ----------------------------------------------------------------------------------

  const running = new Map();
  /** Runs a sync, once at a time; errors are kept on the sync, to be shown. */
  function run(s) {
    if (!running.has(s.id)) {
      running.set(
        s.id,
        syncOnce(s)
          .then(() => (s.error = null))
          .catch((e) => {
            s.error = e?.code === "caldav_not_connected" ? text("revoked", { name: s.ownerName }) : (e?.message ?? String(e));
            nootion.log.warn(`sync ${s.id}: ${s.error}`);
          })
          .finally(() => {
            running.delete(s.id);
            if (syncs[s.id]) save();
          }),
      );
    }
    return running.get(s.id);
  }

  async function syncOnce(s) {
    const acc = accountOf(s.userId);
    if (!acc || `${acc.serverUrl} ${acc.username}` !== s.account) throw fail(409, "caldav_not_connected", "notConnected");
    const tz = s.timeZone;
    const { database } = await nootion.request(s.userId, "GET", `/databases/${encodeURIComponent(s.databaseId)}`);
    const prop = database.properties.find((p) => p.id === s.propertyId);
    if (prop?.type !== "date") throw fail(400, "bad_property", "notDate");
    s.databaseTitle = database.title;
    s.propertyName = prop.name;
    const rows = new Map(database.rows.map((r) => [r.id, r]));
    const rowState = (r) => {
      const v = r.values[s.propertyId];
      return v?.start ? state(r.title ?? "", v.start, v.end ?? null) : null;
    };
    const byHref = new Map(Object.entries(s.links).map(([rowId, l]) => [l.href, rowId]));
    let wrote = false;

    // 1. What changed in the calendar since last time (everything, the first time).
    const top = (await propfind(acc, s.calendarUrl, 0, ["cs:getctag", "d:sync-token", "d:displayname"]))?.[0];
    if (!top) throw fail(404, "not_found", "noCalendar");
    const ctag = xmlText(top.props.getctag) || xmlText(top.props["sync-token"]) || null;
    if (!ctag || ctag !== s.ctag) {
      const listed = await propfind(acc, s.calendarUrl, 1, ["d:getetag", "d:resourcetype"]);
      if (!listed) throw fail(404, "not_found", "noCalendar");
      const self = new URL(s.calendarUrl).pathname.replace(/\/?$/, "/");
      const now = new Map();
      for (const r of listed) {
        if (new URL(r.url).pathname.replace(/\/?$/, "/") === self || /<[\w-]*:?collection(?=[\s/>])/.test(r.props.resourcetype ?? "")) continue;
        now.set(r.url, xmlText(r.props.getetag) || "?");
      }
      const changedHrefs = [...now].filter(([href, etag]) => s.etags[href] !== etag || etag === "?").map(([href]) => href);
      const events = new Map();
      for (let i = 0; i < changedHrefs.length; i += BATCH) {
        for (const r of await multiget(acc, s.calendarUrl, changedHrefs.slice(i, i + BATCH))) events.set(r.href, r);
      }

      for (const href of changedHrefs) {
        const got = events.get(href);
        if (!got) continue; // gone between both requests: seen next time
        s.etags[href] = got.etag ?? now.get(href);
        const e = masterEvent(got.ics);
        if (!e) continue; // a task, a note…
        let rowId = byHref.get(href) ?? null;
        if (!rowId && e.nootionRow && rows.has(e.nootionRow) && !s.links[e.nootionRow]) {
          // Made by this sync, but its link was lost.
          rowId = e.nootionRow;
          s.links[rowId] = { href, pushed: rowState(rows.get(rowId)) };
          byHref.set(href, rowId);
        }
        const remote = eventState(e, tz);
        if (!remote) continue;
        const row = rowId ? rows.get(rowId) : null;
        if (row) {
          const link = s.links[rowId];
          link.etag = s.etags[href];
          const local = rowState(row);
          if (same(remote, link.pushed)) continue; // our own change, coming back
          // Changed on both sides: the latest one wins (Nootion's is sent below).
          if (!same(local, link.pushed) && new Date(row.updatedAt) > (e.modified ?? new Date(0))) continue;
          const res = await nootion.request(s.userId, "PATCH", `/databases/${s.databaseId}/rows/${rowId}`, {
            title: remote.title,
            values: { [s.propertyId]: { start: remote.start, end: remote.end } },
          });
          rows.set(rowId, res.row);
          link.pushed = remote;
        } else if (!rowId) {
          const res = await nootion.request(s.userId, "POST", `/databases/${s.databaseId}/rows`, {
            title: remote.title,
            values: { [s.propertyId]: { start: remote.start, end: remote.end } },
            templateId: null,
          });
          rows.set(res.row.id, res.row);
          s.links[res.row.id] = { href, etag: s.etags[href], pushed: remote };
          byHref.set(href, res.row.id);
        }
      }

      // Events deleted in the calendar: their rows go to the trash.
      for (const href of Object.keys(s.etags)) {
        if (now.has(href)) continue;
        delete s.etags[href];
        const rowId = byHref.get(href);
        if (!rowId) continue;
        if (rows.has(rowId)) await nootion.request(s.userId, "POST", `/databases/${s.databaseId}/rows/delete`, { ids: [rowId] });
        rows.delete(rowId);
        delete s.links[rowId];
        byHref.delete(href);
      }
    }

    // 2. Rows that changed in Nootion.
    const remove = async (rowId, link) => {
      const res = await dav(acc, "DELETE", link.href);
      if (!res.ok && res.status !== 404) throw fail(502, "caldav_refused", "refused", { status: res.status });
      delete s.links[rowId];
      delete s.etags[link.href];
      wrote = true;
    };
    for (const [rowId, row] of rows) {
      const local = rowState(row);
      const link = s.links[rowId];
      if (!local) {
        if (link) await remove(rowId, link);
        continue;
      }
      if (link && same(local, link.pushed)) continue;
      if (link) {
        // Changes only the title and dates of the event, keeping what other apps put in it.
        const current = await dav(acc, "GET", link.href);
        if (current.ok) {
          const ics = updateEvent(current.body.toString("utf8"), local, tz);
          const etag = current.headers.etag ?? link.etag;
          const res = await dav(acc, "PUT", link.href, {
            headers: { "content-type": "text/calendar; charset=utf-8", ...(etag ? { "if-match": etag } : {}) },
            body: ics,
          });
          wrote = true;
          // 412: it changed in the calendar meanwhile; the next run reads it, and the latest change wins.
          if (res.status === 412) continue;
          if (!res.ok) throw fail(502, "caldav_refused", "refused", { status: res.status });
          s.links[rowId] = { href: link.href, etag: res.headers.etag ?? null, pushed: local };
          s.etags[link.href] = res.headers.etag ?? "?";
          continue;
        }
        if (current.status !== 404 && current.status !== 410) throw fail(502, "caldav_refused", "refused", { status: current.status });
        delete s.etags[link.href];
      }
      const uid = randomUUID();
      const href = new URL(`${uid}.ics`, s.calendarUrl.replace(/\/?$/, "/")).href;
      const res = await dav(acc, "PUT", href, {
        headers: { "content-type": "text/calendar; charset=utf-8", "if-none-match": "*" },
        body: newEvent(uid, rowId, local, tz, `${lang().link} : ${nootion.appUrl}/page/${rowId}`, `${nootion.appUrl}/page/${rowId}`),
      });
      wrote = true;
      if (!res.ok) throw fail(502, "caldav_refused", "refused", { status: res.status });
      s.links[rowId] = { href, etag: res.headers.etag ?? null, pushed: local };
      s.etags[href] = res.headers.etag ?? "?";
    }
    // Rows gone from the database (in the trash, or moved away).
    for (const [rowId, link] of Object.entries(s.links)) if (!rows.has(rowId)) await remove(rowId, link);

    // After writing, the calendar's tag changed: the next run lists the events again (only their ETags).
    s.ctag = wrote ? null : ctag;
    s.lastSync = new Date().toISOString();
  }

  /** calendar-multiget: the events at these addresses, with their ETags. */
  async function multiget(acc, calendarUrl, hrefs) {
    const body =
      `<?xml version="1.0" encoding="utf-8"?><c:calendar-multiget ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>` +
      hrefs.map((h) => `<d:href>${xmlEscape(new URL(h).pathname)}</d:href>`).join("") +
      `</c:calendar-multiget>`;
    const res = await dav(acc, "REPORT", calendarUrl, { depth: 1, body });
    if (res.status !== 207) throw fail(502, "caldav_refused", "refused", { status: res.status });
    return parseMultistatus(res.body.toString("utf8"), res.url)
      .filter((r) => r.props["calendar-data"])
      .map((r) => ({ href: r.url, etag: xmlText(r.props.getetag) || null, ics: xmlText(r.props["calendar-data"]) }));
  }

  nootion.every(EVERY_MS, async () => {
    for (const s of Object.values(syncs)) await run(s);
  });

  return () => {};
}

// --- WebDAV XML ---------------------------------------------------------------------------------

const NS = `xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"`;

const propfindBody = (props) => `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props.map((p) => `<${p}/>`).join("")}</d:prop></d:propfind>`;

const xmlEscape = (s) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

/** The text of an element's content: CDATA kept as it is, entities decoded, tags dropped. */
export function xmlText(raw) {
  if (raw == null) return "";
  let out = "";
  for (const part of String(raw).split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)) {
    if (part.startsWith("<![CDATA[")) out += part.slice(9, -3);
    else
      out += part
        .replace(/<[^>]*>/g, "")
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&");
  }
  return out.trim();
}

/**
 * A WebDAV multistatus answer: each response's address (absolute, from `base`) and the raw XML of each property found
 * (status 200), by local name. Namespace prefixes are whatever the server chose, so they are ignored.
 */
export function parseMultistatus(xml, base) {
  const out = [];
  for (const [, block] of xml.matchAll(/<(?:[\w-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?response>/g)) {
    const href = block.match(/<(?:[\w-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?href>/)?.[1];
    if (!href) continue;
    const props = {};
    for (const [, stat] of block.matchAll(/<(?:[\w-]+:)?propstat\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?propstat>/g)) {
      const status = stat.match(/<(?:[\w-]+:)?status\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?status>/)?.[1] ?? "";
      if (!/\s2\d\d\s/.test(` ${status} `)) continue;
      const inner = stat.match(/<(?:[\w-]+:)?prop\b[^>]*>([\s\S]*)<\/(?:[\w-]+:)?prop>/)?.[1] ?? "";
      for (const [, name] of inner.matchAll(/<(?:[\w-]+:)?([\w-]+)\b[^>]*?\/?>/g)) {
        if (props[name] !== undefined) continue;
        // The first element of that name: the property itself, for the properties asked here.
        const m = inner.match(new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>)`));
        if (m) props[name] = m[1] ?? "";
      }
    }
    let url;
    try {
      url = new URL(xmlText(href), base).href;
    } catch {
      continue;
    }
    out.push({ href: xmlText(href), url, props });
  }
  return out;
}

/** The address in a property such as <current-user-principal><href>…</href></…>, made absolute. */
function hrefIn(raw, base) {
  const href = raw?.match(/<(?:[\w-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?href>/)?.[1];
  if (!href) return null;
  try {
    return new URL(xmlText(href), base).href;
  } catch {
    return null;
  }
}

/** A typed server address: http(s) only, https:// added when there is none, no trailing slash ambiguity. */
export function cleanUrl(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

// --- iCalendar (RFC 5545) -------------------------------------------------------------------------

/** Content lines of an iCalendar text, unfolded: [{ name, params, value, raw }]. */
export function parseLines(ics) {
  return String(ics)
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((raw) => {
      // NAME;PARAM=value;PARAM="quoted:value":VALUE
      let i = 0;
      let inQuotes = false;
      for (; i < raw.length; i++) {
        const c = raw[i];
        if (c === '"') inQuotes = !inQuotes;
        else if (c === ":" && !inQuotes) break;
      }
      const head = raw.slice(0, i);
      const value = raw.slice(i + 1);
      const parts = head.match(/(?:[^;"]|"[^"]*")+/g) ?? [head];
      const params = {};
      for (const p of parts.slice(1)) {
        const eq = p.indexOf("=");
        if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
      }
      return { name: (parts[0] ?? "").toUpperCase(), params, value, raw };
    });
}

const unescapeText = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
const escapeText = (s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** The main event of an iCalendar object (not a changed occurrence of a repeating one), or null. */
export function masterEvent(ics) {
  const lines = parseLines(ics);
  let depth = 0;
  let current = null;
  const found = [];
  for (const l of lines) {
    if (l.name === "BEGIN") {
      depth++;
      if (l.value.toUpperCase() === "VEVENT" && !current) current = { depth, props: {} };
    } else if (l.name === "END") {
      if (current && current.depth === depth && l.value.toUpperCase() === "VEVENT") {
        found.push(current.props);
        current = null;
      }
      depth--;
    } else if (current && depth === current.depth && !(l.name in current.props)) {
      current.props[l.name] = l;
    }
  }
  const p = found.find((e) => !e["RECURRENCE-ID"]);
  if (!p) return null;
  const modified = p["LAST-MODIFIED"] ?? p.DTSTAMP;
  return {
    uid: p.UID?.value ?? null,
    summary: p.SUMMARY ? unescapeText(p.SUMMARY.value) : "",
    start: p.DTSTART ?? null,
    end: p.DTEND ?? null,
    duration: p.DURATION?.value ?? null,
    nootionRow: p["X-NOOTION-ROW"]?.value ?? null,
    modified: modified ? parseInstant(modified.value) : null,
  };
}

/** 20261105T093000Z as a Date (null when it isn't a UTC date and time). */
function parseInstant(v) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v ?? "");
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

/**
 * A DTSTART or DTEND as Nootion stores it: "2026-11-05" for a date, "2026-11-05T09:30" (wall-clock time in `timeZone`)
 * for a date and time, whether it is in UTC, in another time zone (TZID) or floating.
 */
export function icalDate(line, timeZone) {
  if (!line) return null;
  const v = line.value.trim();
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (d) return `${d[1]}-${d[2]}-${d[3]}`;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  if (m[7]) return wallClock(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), timeZone);
  const tz = tzidOf(line.params.TZID);
  if (tz && tz !== timeZone) return wallClock(zonedToUtc(wall, tz), timeZone);
  return wall;
}

/** An event's title and dates as Nootion stores them (the end of an all-day event is the last day). */
export function eventState(e, timeZone) {
  const start = icalDate(e.start, timeZone);
  if (!start) return null;
  let end = icalDate(e.end, timeZone);
  if (!end && e.duration) end = addDuration(start, e.duration);
  if (!start.includes("T")) {
    const last = end && !end.includes("T") ? addDays(end, -1) : null;
    return state(e.summary, start, last && last > start ? last : null);
  }
  if (end && !end.includes("T")) end = null;
  return state(e.summary, start, end && end > start ? end : null);
}

/** A stored date + an iCalendar DURATION (P1D, PT1H30M, P1W…). */
export function addDuration(start, duration) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration.trim());
  if (!m || m[1] === "-") return null;
  const days = Number(m[2] ?? 0) * 7 + Number(m[3] ?? 0);
  const minutes = Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0);
  if (!start.includes("T")) return addDays(start, days);
  return addMinutes(start, days * 24 * 60 + minutes);
}

/** DTSTART and DTEND lines from a row's dates: dates for all-day events, UTC times otherwise. */
export function icalDates({ start, end }, timeZone) {
  const compact = (date) => date.replace(/-/g, "");
  if (!start.includes("T")) {
    const last = end && !end.includes("T") && end > start ? end : start;
    return [`DTSTART;VALUE=DATE:${compact(start)}`, `DTEND;VALUE=DATE:${compact(addDays(last, 1))}`];
  }
  let stop = end ?? addMinutes(start, 60);
  if (!stop.includes("T")) stop = `${stop}${start.slice(10)}`;
  if (stop <= start) stop = addMinutes(start, 60);
  return [`DTSTART:${utcStamp(zonedToUtc(start, timeZone))}`, `DTEND:${utcStamp(zonedToUtc(stop, timeZone))}`];
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** A new iCalendar event for a row. */
export function newEvent(uid, rowId, local, timeZone, description, url) {
  const now = utcStamp(Date.now());
  return foldAll([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nootion//CalDAV plugin//EN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${now}`,
    `CREATED:${now}`,
    `LAST-MODIFIED:${now}`,
    `SUMMARY:${escapeText(local.title)}`,
    ...icalDates(local, timeZone),
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${url}`,
    `X-NOOTION-ROW:${rowId}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]);
}

/**
 * An existing iCalendar object with the main event's title and dates replaced: everything else (alarms, attendees,
 * location, other occurrences…) stays as it was.
 */
export function updateEvent(ics, local, timeZone) {
  const lines = String(ics)
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const replaced = ["SUMMARY", "DTSTART", "DTEND", "DURATION", "DTSTAMP", "LAST-MODIFIED", "SEQUENCE"];
  const now = utcStamp(Date.now());
  const out = [];
  const stack = [];
  /** The VEVENT being read: its lines, each marked as the event's own property or part of a nested block. */
  let block = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    const name = upper.split(/[;:]/, 1)[0];
    if (name === "BEGIN") {
      stack.push(upper.slice(6).trim());
      if (!block && stack.at(-1) === "VEVENT") {
        block = { depth: stack.length, lines: [{ line, own: false }] };
        continue;
      }
    }
    if (block) {
      block.lines.push({ line, own: stack.length === block.depth && name !== "END" });
      if (name === "END" && stack.length === block.depth) {
        const own = block.lines.filter((l) => l.own).map((l) => l.line);
        const override = own.some((l) => /^RECURRENCE-ID[;:]/i.test(l));
        if (override) out.push(...block.lines.map((l) => l.line));
        else {
          const seq = own.find((l) => /^SEQUENCE[;:]/i.test(l));
          const sequence = seq ? Number(seq.slice(seq.indexOf(":") + 1)) || 0 : 0;
          const kept = block.lines.slice(0, -1).filter((l) => !(l.own && replaced.includes(l.line.toUpperCase().split(/[;:]/, 1)[0])));
          out.push(
            ...kept.map((l) => l.line),
            `SUMMARY:${escapeText(local.title)}`,
            ...icalDates(local, timeZone),
            `DTSTAMP:${now}`,
            `LAST-MODIFIED:${now}`,
            `SEQUENCE:${sequence + 1}`,
            line,
          );
        }
        block = null;
      }
    } else out.push(line);
    if (name === "END") stack.pop();
  }
  return foldAll(out);
}

/** Lines folded at 75 octets (RFC 5545 §3.1), CRLF-terminated. */
function foldAll(lines) {
  const out = [];
  for (const line of lines) {
    let rest = line;
    let first = true;
    while (Buffer.byteLength(rest) > (first ? 75 : 74)) {
      let cut = 0;
      let bytes = 0;
      for (const ch of rest) {
        const n = Buffer.byteLength(ch);
        if (bytes + n > (first ? 75 : 74)) break;
        bytes += n;
        cut += ch.length;
      }
      out.push((first ? "" : " ") + rest.slice(0, cut));
      rest = rest.slice(cut);
      first = false;
    }
    out.push((first ? "" : " ") + rest);
  }
  return `${out.join("\r\n")}\r\n`;
}

// --- Dates ---------------------------------------------------------------------------------------

/** A row or event as compared between both sides: an end equal to the default one (1 hour, or the same day) is none. */
export function state(title, start, end) {
  let e = end && end !== start ? end : null;
  if (e && start.includes("T") && e === addMinutes(start, 60)) e = null;
  return { title: title.trim(), start, end: e };
}

const same = (a, b) => !!a && !!b && a.title === b.title && a.start === b.start && a.end === b.end;

/** "2026-11-02" + n days. */
export function addDays(date, n) {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-11-02T09:30" + n minutes, as wall-clock time. */
export function addMinutes(dateTime, n) {
  const d = new Date(`${dateTime}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + n);
  return d.toISOString().slice(0, 16);
}

/** An instant as wall-clock time in a time zone: "2026-11-02T09:30". */
export function wallClock(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Wall-clock time in a time zone ("2026-11-02T09:30") as an instant (ms). */
export function zonedToUtc(wall, timeZone) {
  const asUtc = Date.parse(`${wall}:00Z`);
  let guess = asUtc;
  // Two rounds settle the offset, daylight saving changes included.
  for (let i = 0; i < 2; i++) guess = asUtc - (Date.parse(`${wallClock(guess, timeZone)}:00Z`) - guess);
  return guess;
}

export function validTimeZone(tz) {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Windows names some servers (Exchange, Outlook) use for time zones. */
const WINDOWS_ZONES = {
  "Romance Standard Time": "Europe/Paris",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "GMT Standard Time": "Europe/London",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
  UTC: "UTC",
};

/**
 * An IANA time zone from a TZID ("Europe/Paris", "/mozilla.org/20050126_1/Europe/Paris", a Windows name) or from a
 * whole VTIMEZONE (a calendar's time zone); null when it can't be told.
 */
export function tzidOf(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  const inside = /TZID[^:\r\n]*:([^\r\n]+)/.exec(s);
  if (inside) s = inside[1].trim();
  s = s.replace(/^"|"$/g, "");
  if (WINDOWS_ZONES[s]) return WINDOWS_ZONES[s];
  if (validTimeZone(s)) return s;
  // Prefixed ids: keep the last Area/City part.
  const m = /([A-Za-z_]+\/[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)?)$/.exec(s);
  if (m && validTimeZone(m[1])) return m[1];
  return null;
}
