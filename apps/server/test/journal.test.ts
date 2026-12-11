import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});

const day = async (c: Client, date: string) =>
  (await c.post("/api/journal/day", { date })).json() as { page: { id: string; title: string; parentId: string; position: number }; created: boolean };
const range = async (c: Client, from: string, to: string) => (await c.get(`/api/journal?from=${from}&to=${to}`)).json();
const links = async (pageId: string) =>
  ((await boris.get(`/api/pages/${pageId}/content`)).json().content.content as { content?: { type: string; attrs: { pageId: string } }[] }[])
    .flatMap((n) => n.content ?? [])
    .filter((n) => n.type === "pageLink")
    .map((n) => n.attrs.pageId);

describe("daily notes", () => {
  it("makes one note per day under the journal, titled with the date, and finds it again", async () => {
    const first = await day(boris, "2026-12-11");
    expect(first.created).toBe(true);
    expect(first.page.title).toBe("Vendredi 11 décembre 2026");
    const journal = (await boris.get(`/api/pages/${first.page.parentId}`)).json().page;
    expect(journal).toMatchObject({ title: "Journal", icon: "📔", workspaceId: ws, parentId: null, journal: true, journalDate: null });
    expect((await boris.get(`/api/pages/${first.page.id}`)).json().page).toMatchObject({ journalDate: "2026-12-11", journal: false, icon: "🗓️" });

    // Renamed, it is still the note of that day.
    await boris.patch(`/api/pages/${first.page.id}`, { title: "Une bonne journée" });
    const again = await day(boris, "2026-12-11");
    expect(again).toMatchObject({ created: false, page: { id: first.page.id, title: "Une bonne journée" } });

    // Newer days sit above older ones, whatever the order they were made in.
    const older = await day(boris, "2026-12-09");
    const newer = await day(boris, "2027-01-02");
    expect(newer.page.position).toBeLessThan(first.page.position);
    expect(first.page.position).toBeLessThan(older.page.position);
    expect(await links(journal.id)).toEqual([first.page.id, older.page.id, newer.page.id]);
  });

  it("lists the notes of a range, with the nearest ones before and after", async () => {
    const a = await day(boris, "2026-11-28");
    const b = await day(boris, "2026-12-03");
    const c = await day(boris, "2026-12-20");
    const d = await day(boris, "2027-01-05");
    const dec = await range(boris, "2026-12-01", "2026-12-31");
    expect(dec.days.map((x: { date: string; pageId: string }) => [x.date, x.pageId])).toEqual([
      ["2026-12-03", b.page.id],
      ["2026-12-20", c.page.id],
    ]);
    expect(dec.before).toMatchObject({ date: "2026-11-28", pageId: a.page.id });
    expect(dec.after).toMatchObject({ date: "2027-01-05", pageId: d.page.id });
    expect(dec.templateId).toBeNull();

    // A note in the trash is no longer the note of its day: a new one is made.
    await boris.delete(`/api/pages/${b.page.id}`);
    expect((await range(boris, "2026-12-01", "2026-12-31")).days).toHaveLength(1);
    const again = await day(boris, "2026-12-03");
    expect(again.created).toBe(true);
    expect(again.page.id).not.toBe(b.page.id);
  });

  it("starts new notes from the chosen template", async () => {
    const tpl = await boris.createPage(ws, "Modèle journal");
    await boris.put(`/api/pages/${tpl}/content`, { markdown: "## Gratitude\n\n- [ ] Trois choses" });
    expect((await boris.put("/api/journal/settings", { templateId: tpl })).statusCode).toBe(400);
    await boris.patch(`/api/pages/${tpl}`, { template: true, icon: "🌅" });
    expect((await boris.put("/api/journal/settings", { templateId: tpl })).json()).toEqual({ templateId: tpl });

    const note = await day(boris, "2026-12-12");
    expect(note.page.title).toBe("Samedi 12 décembre 2026");
    const detail = (await boris.get(`/api/pages/${note.page.id}`)).json().page;
    expect(detail).toMatchObject({ icon: "🌅", template: false, journalDate: "2026-12-12" });
    expect((await boris.get(`/api/pages/${note.page.id}/content`)).json().markdown).toContain("Gratitude");
    expect((await range(boris, "2026-12-01", "2026-12-31")).templateId).toBe(tpl);

    // A template deleted since: empty pages again.
    await boris.delete(`/api/pages/${tpl}`);
    expect((await range(boris, "2026-12-01", "2026-12-31")).templateId).toBeNull();
    const plain = await day(boris, "2026-12-13");
    expect((await boris.get(`/api/pages/${plain.page.id}/content`)).json().markdown.trim()).toBe("");

    await boris.put("/api/journal/settings", { templateId: null });
  });

  it("keeps each person's journal to themselves, and refuses bad dates", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice", locale: "en" });
    const mine = await day(boris, "2026-12-11");
    const hers = await day(alice, "2026-12-11");
    expect(hers.page.id).not.toBe(mine.page.id);
    expect(hers.page.title).toBe("Friday, December 11, 2026");
    expect((await alice.get(`/api/pages/${mine.page.id}`)).statusCode).toBe(404);

    for (const date of ["2026-02-30", "11/12/2026", "", "2026-13-01"]) {
      expect((await boris.post("/api/journal/day", { date })).statusCode).toBe(400);
    }
    expect((await boris.get("/api/journal?from=2026-12-01")).statusCode).toBe(400);
  });

  it("is off until the person turns it on", async () => {
    expect((await boris.get("/api/auth/me")).json().user.dailyNotes).toBe(false);
    expect((await boris.patch("/api/auth/me", { dailyNotes: true })).json().user.dailyNotes).toBe(true);
    expect((await boris.get("/api/auth/me")).json().user.dailyNotes).toBe(true);
    await boris.patch("/api/auth/me", { dailyNotes: false });
    expect((await boris.get("/api/auth/me")).json().user.dailyNotes).toBe(false);
  });

  it("comes back if the journal was deleted", async () => {
    const first = (await day(boris, "2026-12-11")).page.parentId;
    await boris.delete(`/api/pages/${first}`);
    const next = await day(boris, "2026-12-11");
    expect(next.created).toBe(true);
    expect(next.page.parentId).not.toBe(first);
  });
});
