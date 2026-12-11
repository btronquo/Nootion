import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startCalDav, type CalServer } from "./caldav-fake.js";
// @ts-expect-error: the plugin is plain JavaScript
import { eventState, masterEvent, parseMultistatus, tzidOf, updateEvent, zonedToUtc } from "../plugins/caldav/server.js";

let app: FastifyInstance;
let cal: CalServer;
let boris: Client;
let db: string;
let due: string;
let team: string;
const TZ = "Europe/Paris";

beforeEach(async () => {
  cal = await startCalDav();
  app = await makeApp();
  boris = await setupAdmin(app);
  team = (await boris.post("/api/workspaces", { name: "Maison" })).json().workspace.id;
  const database = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tâches" })).json().database;
  db = database.id;
  due = (await boris.post(`/api/databases/${db}/properties`, { name: "Échéance", type: "date", config: {} })).json().property.id;
}, 30000);

afterEach(async () => {
  await app.close();
  await cal.close();
});

/** The administrator sets the server for everyone, then Boris connects his account. */
async function connect(c: Client = boris) {
  await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url } });
  const res = await c.post("/api/plugins/caldav/account", { username: cal.username, password: cal.password });
  expect(res.statusCode, res.body).toBe(200);
}

const ics = (uid: string, lines: string[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Test//EN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTAMP:20261101T080000Z",
    ...lines,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

const addRow = async (title: string, date: { start: string; end?: string } | null) =>
  (await boris.post(`/api/databases/${db}/rows`, { title, values: date ? { [due]: date } : {}, templateId: null })).json().row.id as string;
const rows = async () =>
  Object.fromEntries(
    ((await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[]).map((r) => {
      const v = r.values[due] as { start: string; end?: string | null } | null;
      return [r.title, v ? { start: v.start, end: v.end ?? null } : null];
    }),
  );
/** The calendar's events, by title: their dates as Nootion would store them. */
const events = async () =>
  Object.fromEntries(
    (await cal.events()).map(({ ics }) => {
      const e = masterEvent(ics);
      const s = eventState(e, TZ);
      return [s.title, { start: s.start, end: s.end }];
    }),
  );
const rawEvent = async (title: string) => (await cal.events()).find((e) => masterEvent(e.ics).summary === title)?.ics ?? "";
const writes = (from: number) => cal.calls.slice(from).filter((c) => !/^(GET|PROPFIND|REPORT) /.test(c));

describe("caldav plugin", () => {
  it("connects each person's account and lists the calendars where events can be written", async () => {
    await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url } });
    expect((await boris.get("/api/plugins/caldav/status")).json()).toMatchObject({ connected: false, fixedUrl: `${cal.url}/` });
    // A wrong password is refused.
    const bad = await boris.post("/api/plugins/caldav/account", { username: cal.username, password: "nope" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toBe("Le serveur a refusé ce nom d'utilisateur ou ce mot de passe.");

    await connect();
    expect((await boris.get("/api/plugins/caldav/status")).json()).toMatchObject({ connected: true, account: `boris · ${new URL(cal.url).host}` });
    const stored = app.db.$client.prepare("select value from plugin_user_data where plugin_id = 'caldav'").all() as { value: string }[];
    expect(stored[0]!.value).not.toContain(cal.password);
    // The task list isn't offered.
    expect((await boris.get("/api/plugins/caldav/calendars")).json().calendars).toEqual([
      { id: cal.calendarUrl, name: "Famille", color: "#7986cb", timeZone: null },
    ]);

    expect((await boris.get("/api/plugins/accounts")).json().accounts).toEqual([
      { pluginId: "caldav", name: "Agenda CalDAV", account: `boris · ${new URL(cal.url).host}` },
    ]);
    expect((await boris.request("DELETE", "/api/plugins/accounts/caldav")).statusCode).toBe(200);
    expect((await boris.get("/api/plugins/caldav/calendars")).statusCode).toBe(409);
  });

  it("refuses addresses of the local network that people type, unless the administrator allows them", async () => {
    await boris.patch("/api/admin/plugins/caldav", { enabled: true });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const typed = { url: cal.url, username: cal.username, password: cal.password };
    const refused = await alice.post("/api/plugins/caldav/account", typed);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("caldav_private");
    expect((await alice.post("/api/plugins/caldav/account", { ...typed, url: "ftp://example.org" })).statusCode).toBe(400);

    await boris.patch("/api/admin/plugins/caldav", { values: { allowPrivate: true } });
    // The address of the server's root is enough: the calendars are found from there.
    const ok = await alice.post("/api/plugins/caldav/account", typed);
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await alice.get("/api/plugins/caldav/calendars")).json().calendars.map((c: { name: string }) => c.name)).toEqual(["Famille"]);
  });

  it("syncs rows and events both ways", async () => {
    await connect();
    const dentist = await addRow("Dentiste", { start: "2026-11-05T09:30" });
    await addRow("Vacances", { start: "2026-12-20", end: "2026-12-24" });
    await addRow("Sans date", null);
    await cal.put("bday.ics", ics("bday", ["SUMMARY:Anniversaire Léa", "DTSTART;VALUE=DATE:20261110", "DTEND;VALUE=DATE:20261111"]));
    // A repeating event, in another time zone, with a changed occurrence: one row, at its first date.
    await cal.put(
      "yoga.ics",
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:yoga",
        "DTSTAMP:20261101T080000Z",
        "SUMMARY:Yoga\\, salle 2",
        "DTSTART;TZID=America/New_York:20261103T120000",
        "DURATION:PT1H30M",
        "RRULE:FREQ=WEEKLY",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:yoga",
        "DTSTAMP:20261101T080000Z",
        "RECURRENCE-ID;TZID=America/New_York:20261110T120000",
        "SUMMARY:Yoga (annulé)",
        "DTSTART;TZID=America/New_York:20261110T130000",
        "DTEND;TZID=America/New_York:20261110T140000",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    );

    const created = await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ });
    expect(created.statusCode, created.body).toBe(200);
    const sync = created.json().sync;
    expect(sync).toMatchObject({
      databaseTitle: "Tâches",
      propertyName: "Échéance",
      calendarName: "Famille",
      ownerName: "Boris",
      mine: true,
      error: null,
      events: 4,
    });

    // Rows with a date became events (times in UTC, all-day events end the day after)…
    const raw = await rawEvent("Dentiste");
    expect(raw).toContain("DTSTART:20261105T083000Z");
    expect(raw).toContain("DTEND:20261105T093000Z");
    expect(raw).toContain(`X-NOOTION-ROW:${dentist}`);
    expect(raw.replace(/\r\n /g, "")).toContain(`DESCRIPTION:Ouvrir dans Nootion : http://localhost:3000/page/${dentist}`);
    expect(await rawEvent("Vacances")).toContain("DTEND;VALUE=DATE:20261225");
    // …and events became rows.
    expect(await rows()).toEqual({
      Dentiste: { start: "2026-11-05T09:30", end: null },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Anniversaire Léa": { start: "2026-11-10", end: null },
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
    });

    // Nothing changed: nothing is written, and the events aren't even listed again.
    const before = cal.calls.length;
    const again = await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(again.json().sync.error).toBeNull();
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(writes(before)).toEqual([]);
    expect(cal.calls.slice(before).filter((c) => c.startsWith("REPORT"))).toEqual([]);

    // Changes in the calendar: an event moved (in UTC) and renamed, keeping its alarm; one deleted; one added.
    const dentistFile = (await cal.events()).find((e) => masterEvent(e.ics).summary === "Dentiste")!.name;
    await cal.put(
      dentistFile,
      ics(masterEvent(raw).uid, [
        "SUMMARY:Dentiste (Dr Martin)",
        "LAST-MODIFIED:20261102T080000Z",
        "DTSTART:20261106T130000Z",
        "DTEND:20261106T143000Z",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Rappel",
        "TRIGGER:-PT15M",
        "END:VALARM",
      ]),
    );
    await cal.remove("bday.ics");
    await cal.put(
      "meeting.ics",
      ics("meeting", ["SUMMARY:Réunion école", "DTSTART;TZID=Europe/Paris:20261112T180000", "DTEND;TZID=Europe/Paris:20261112T190000"]),
    );
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(await rows()).toEqual({
      "Dentiste (Dr Martin)": { start: "2026-11-06T14:00", end: "2026-11-06T15:30" },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
      "Réunion école": { start: "2026-11-12T18:00", end: null },
    });
    // The deleted event's row went to the trash.
    expect(JSON.stringify((await boris.get(`/api/workspaces/${team}/trash`)).json())).toContain("Anniversaire Léa");

    // Changes in Nootion: a row renamed and moved, a date removed, a row trashed, a new dated row.
    const all = (await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string }[];
    const id = (title: string) => all.find((r) => r.title === title)!.id;
    await boris.patch(`/api/databases/${db}/rows/${id("Dentiste (Dr Martin)")}`, {
      title: "Dentiste; contrôle",
      values: { [due]: { start: "2026-11-09T10:00", end: "2026-11-09T10:45" } },
    });
    await boris.patch(`/api/databases/${db}/rows/${id("Vacances")}`, { values: { [due]: null } });
    await boris.post(`/api/databases/${db}/rows/delete`, { ids: [id("Réunion école")] });
    await addRow("Courses", { start: "2026-11-07" });
    const res = (await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).json().sync;
    expect(res).toMatchObject({ error: null, events: 3 });
    expect(await events()).toEqual({
      "Dentiste; contrôle": { start: "2026-11-09T10:00", end: "2026-11-09T10:45" },
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
      Courses: { start: "2026-11-07", end: null },
    });
    // The changed event kept what the other app put in it, and its address.
    const changed = await rawEvent("Dentiste; contrôle");
    expect(changed).toContain("SUMMARY:Dentiste\\; contrôle");
    expect(changed).toContain("BEGIN:VALARM");
    expect(changed).toContain("TRIGGER:-PT15M");
    expect(changed).toContain("SEQUENCE:1");
    expect((await cal.events()).some((e) => e.name === dentistFile)).toBe(true);

    // Then nothing more to do on either side.
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    const n = cal.calls.length;
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(writes(n)).toEqual([]);
    expect(Object.keys(await rows()).sort()).toEqual(["Courses", "Dentiste; contrôle", "Sans date", "Vacances", "Yoga, salle 2"]);
  });

  it("lets the latest change win when both sides changed", async () => {
    await connect();
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const sync = (await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    const file = (await cal.events())[0]!;
    const uid = masterEvent(file.ics).uid;
    // Changed in the calendar long ago (by its LAST-MODIFIED), then in Nootion: Nootion's change wins.
    await cal.put(file.name, ics(uid, ["SUMMARY:Ancien", "LAST-MODIFIED:20200101T000000Z", "DTSTART:20261105T083000Z"]));
    const rowId = (await boris.get(`/api/databases/${db}`)).json().database.rows[0].id;
    await boris.patch(`/api/databases/${db}/rows/${rowId}`, { title: "Récent" });
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(Object.keys(await events())).toEqual(["Récent"]);
    expect(Object.keys(await rows())).toEqual(["Récent"]);
    // Changed in Nootion, then in the calendar later on: the calendar's change wins.
    await boris.patch(`/api/databases/${db}/rows/${rowId}`, { title: "Nootion" });
    await cal.put(file.name, ics(uid, ["SUMMARY:Agenda", "LAST-MODIFIED:20991231T000000Z", "DTSTART:20261105T083000Z"]));
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(Object.keys(await rows())).toEqual(["Agenda"]);
    expect(Object.keys(await events())).toEqual(["Agenda"]);
  });

  it("shows errors on the sync, only shows it to people who can see the database, and only its owner stops it", async () => {
    await connect();
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;
    const body = { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ };
    // A column that isn't a date, an unknown time zone, a calendar that isn't one of the account's are refused.
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, propertyId: title })).statusCode).toBe(400);
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, timeZone: "Mars/Olympus" })).statusCode).toBe(400);
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, calendarId: "http://169.254.169.254/latest/" })).statusCode).toBe(404);
    const sync = (await boris.post("/api/plugins/caldav/syncs", body)).json().sync;

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(404);
    expect((await alice.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(403);

    // The password changed on the server: the sync says so.
    cal.setPassword("changed");
    const failed = (await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).json().sync;
    expect(failed.error).toBe("Le serveur CalDAV refuse la connexion de Boris : il faut reconnecter le compte.");

    expect((await boris.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(404);
  });
});

describe("caldav iCalendar and WebDAV helpers", () => {
  it("reads dates in UTC, in a time zone, floating, with a duration, and all-day ones", () => {
    const e = (lines: string[]) => eventState(masterEvent(ics("x", ["SUMMARY:T", ...lines])), TZ);
    expect(e(["DTSTART:20260701T100000Z", "DTEND:20260701T113000Z"])).toEqual({ title: "T", start: "2026-07-01T12:00", end: "2026-07-01T13:30" });
    expect(e(["DTSTART;TZID=/mozilla.org/20050126_1/Europe/London:20260101T090000"])).toEqual({ title: "T", start: "2026-01-01T10:00", end: null });
    expect(e(['DTSTART;TZID="Romance Standard Time":20260101T090000', "DURATION:PT2H"])).toEqual({
      title: "T",
      start: "2026-01-01T09:00",
      end: "2026-01-01T11:00",
    });
    expect(e(["DTSTART:20260101T090000", "DTEND:20260101T100000"])).toEqual({ title: "T", start: "2026-01-01T09:00", end: null });
    expect(e(["DTSTART;VALUE=DATE:20260101", "DURATION:P3D"])).toEqual({ title: "T", start: "2026-01-01", end: "2026-01-03" });
    expect(e(["DTSTART:20260101"])).toEqual({ title: "T", start: "2026-01-01", end: null });
    // Folded lines and escaped text.
    expect(
      masterEvent(
        "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Une très longue\r\n  ligne\\, pliée\\nen deux\r\nDTSTART:20260101\r\nEND:VEVENT\r\nEND:VCALENDAR",
      ).summary,
    ).toBe("Une très longue ligne, pliée\nen deux");
    expect(masterEvent("BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:1\r\nEND:VTODO\r\nEND:VCALENDAR")).toBeNull();
  });

  it("handles daylight saving changes", () => {
    expect(new Date(zonedToUtc("2026-03-29T03:30", TZ)).toISOString()).toBe("2026-03-29T01:30:00.000Z");
    expect(new Date(zonedToUtc("2026-10-25T12:00", TZ)).toISOString()).toBe("2026-10-25T11:00:00.000Z");
    expect(new Date(zonedToUtc("2026-07-01T12:00", "UTC")).toISOString()).toBe("2026-07-01T12:00:00.000Z");
  });

  it("only replaces the main event's title and dates, and folds long lines", () => {
    const before = [
      "BEGIN:VCALENDAR",
      "BEGIN:VTIMEZONE",
      "TZID:Europe/Paris",
      "BEGIN:STANDARD",
      "DTSTART:19701025T030000",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:r",
      "SUMMARY:Old",
      "SEQUENCE:4",
      "LOCATION:Lyon",
      "DTSTART;TZID=Europe/Paris:20260101T090000",
      "DURATION:PT1H",
      "RRULE:FREQ=DAILY",
      "BEGIN:VALARM",
      "TRIGGER:-PT5M",
      "DESCRIPTION:Alarm",
      "END:VALARM",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:r",
      "RECURRENCE-ID;TZID=Europe/Paris:20260102T090000",
      "SUMMARY:Override",
      "DTSTART;TZID=Europe/Paris:20260102T100000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const title = "A".repeat(100) + "é";
    const after = updateEvent(before, { title, start: "2026-01-01T10:00", end: null }, TZ);
    const unfolded = after.replace(/\r\n /g, "");
    expect(after.split("\r\n").every((l: string) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(unfolded).toContain(`SUMMARY:${title}`);
    expect(unfolded).toContain("DTSTART:20260101T090000Z\r\nDTEND:20260101T100000Z");
    expect(unfolded).toContain("SEQUENCE:5");
    expect(unfolded).not.toContain("DURATION");
    for (const kept of [
      "LOCATION:Lyon",
      "RRULE:FREQ=DAILY",
      "TRIGGER:-PT5M",
      "DESCRIPTION:Alarm",
      "SUMMARY:Override",
      "DTSTART:19701025T030000",
      "DTSTART;TZID=Europe/Paris:20260102T100000",
    ]) {
      expect(unfolded).toContain(kept);
    }
    expect(masterEvent(after).summary).toBe(title);
  });

  it("reads multistatus answers whatever their namespace prefixes", () => {
    const xml = `<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:X="urn:ietf:params:xml:ns:caldav"><response><href>/cal/a%20b.ics</href><propstat><prop><getetag>"1"</getetag><X:calendar-data><![CDATA[BEGIN:VCALENDAR]]></X:calendar-data></prop><status>HTTP/1.1 200 OK</status></propstat><propstat><prop><displayname/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response></multistatus>`;
    const [r] = parseMultistatus(xml, "https://dav.example.org/cal/");
    expect(r.url).toBe("https://dav.example.org/cal/a%20b.ics");
    expect(r.props.getetag).toBe('"1"');
    expect(r.props["calendar-data"]).toContain("BEGIN:VCALENDAR");
    expect(r.props.displayname).toBeUndefined();
    expect(tzidOf("BEGIN:VCALENDAR\r\nBEGIN:VTIMEZONE\r\nTZID:Europe/Brussels\r\nEND:VTIMEZONE")).toBe("Europe/Brussels");
    expect(tzidOf("Nowhere/Land")).toBeNull();
  });
});
