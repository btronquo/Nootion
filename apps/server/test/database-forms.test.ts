import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseProperty } from "@nootion/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let anon: Client;

const NOW = "2026-12-11T14:30";

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  // A visitor whose browser asks for French.
  anon = new Client(app);
  const request = anon.request.bind(anon);
  anon.request = (method, url, body, headers = {}) => request(method, url, body, { "accept-language": "fr", ...headers });
});

async function createDb(c: Client, title = "Inscriptions"): Promise<DatabaseData> {
  const res = await c.post("/api/databases", { workspaceId: await c.personalWorkspace(), parentId: null, title });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function addProp(c: Client, dbId: string, name: string, type: string, config = {}): Promise<DatabaseProperty> {
  const res = await c.post(`/api/databases/${dbId}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
const rows = async (id: string) => (await boris.get(`/api/databases/${id}`)).json().database.rows as DatabaseData["rows"];

/** A sign-up database: name, e-mail, coming (yes/no), how many people, a meal choice and a private note. */
async function signUps() {
  const d = await createDb(boris);
  const title = d.properties.find((p) => p.type === "title")!;
  const email = await addProp(boris, d.id, "E-mail", "email");
  const coming = await addProp(boris, d.id, "Présent", "checkbox");
  const guests = await addProp(boris, d.id, "Personnes", "number");
  const meal = await addProp(boris, d.id, "Repas", "select", {
    options: [
      { id: "veg", name: "Végétarien", color: "green" },
      { id: "meat", name: "Viande", color: "red" },
    ],
  });
  const owner = await addProp(boris, d.id, "Responsable", "person");
  return { d, title, email, coming, guests, meal, owner };
}

describe("database forms", () => {
  it("start with a question per column that can be asked, and give a link", async () => {
    const { d, title, email, owner } = await signUps();
    expect((await boris.get(`/api/databases/${d.id}/form`)).json()).toEqual({ form: null, available: true });
    const res = await boris.put(`/api/databases/${d.id}/form`, {});
    expect(res.statusCode, res.body).toBe(200);
    const { form } = res.json();
    expect(form.url).toBe(`http://localhost:3000/form/${form.token}`);
    expect(form.accepting).toBe(true);
    expect(form.responses).toBe(0);
    const asked = form.config.questions.map((q: { propertyId: string }) => q.propertyId);
    expect(asked[0]).toBe(title.id);
    expect(asked).toContain(email.id);
    // People columns would show the team to strangers.
    expect(asked).not.toContain(owner.id);
    expect(form.config.questions[0].required).toBe(true);
  });

  it("make a row from each answer, as the form's author, and say thank you", async () => {
    const { d, title, email, coming, guests, meal } = await signUps();
    const { form } = (
      await boris.put(`/api/databases/${d.id}/form`, {
        config: {
          title: "Fête de fin d'année",
          description: "Dites-nous si vous venez.",
          questions: [
            { propertyId: title.id, label: "Votre nom", required: true },
            { propertyId: email.id, required: true },
            { propertyId: coming.id, label: "Vous venez ?" },
            { propertyId: guests.id, condition: { propertyId: coming.id, op: "is", value: "true" } },
            { propertyId: meal.id, condition: { propertyId: coming.id, op: "is", value: "true" }, required: true },
          ],
          thanks: { title: "Merci !", message: "À bientôt.", again: false },
        },
      })
    ).json();

    const shown = (await anon.get(`/api/database-forms/${form.token}`)).json();
    expect(shown.title).toBe("Fête de fin d'année");
    expect(shown.questions.map((q: { label: string }) => q.label)).toEqual(["Votre nom", "E-mail", "Vous venez ?", "Personnes", "Repas"]);
    expect(shown.questions[4].options).toEqual([
      { id: "veg", name: "Végétarien", color: "green" },
      { id: "meat", name: "Viande", color: "red" },
    ]);
    expect(shown.questions[3].condition).toEqual({ propertyId: coming.id, op: "is", value: "true" });

    // Required questions, checked values.
    const missing = await anon.post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [title.id]: "Alice" } });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().message).toBe("Merci de répondre à « E-mail ».");
    const badEmail = await anon.post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [title.id]: "Alice", [email.id]: "pas-un-mail" } });
    expect(badEmail.json().message).toBe("La réponse à « E-mail » n'est pas valide.");

    // Coming: the meal is asked, and required.
    const noMeal = await anon.post(`/api/database-forms/${form.token}`, {
      now: NOW,
      answers: { [title.id]: "Alice", [email.id]: "alice@example.org", [coming.id]: true },
    });
    expect(noMeal.json().message).toBe("Merci de répondre à « Repas ».");
    const sent = await anon.post(`/api/database-forms/${form.token}`, {
      now: NOW,
      answers: { [title.id]: "Alice", [email.id]: "alice@example.org", [coming.id]: true, [guests.id]: "3", [meal.id]: "veg" },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json()).toEqual({ ok: true, title: "Merci !", message: "À bientôt.", again: false, redirect: null });

    // Not coming: the hidden questions are left out, even when a value is sent for them.
    const declined = await anon.post(`/api/database-forms/${form.token}`, {
      now: NOW,
      answers: { [title.id]: "Bob", [email.id]: "bob@example.org", [coming.id]: false, [guests.id]: 5, [meal.id]: "meat" },
    });
    expect(declined.statusCode, declined.body).toBe(200);

    const list = await rows(d.id);
    expect(list).toHaveLength(2);
    const alice = list.find((r) => r.title === "Alice")!;
    expect(alice.values[email.id]).toBe("alice@example.org");
    expect(alice.values[guests.id]).toBe(3);
    expect(alice.values[meal.id]).toBe("veg");
    expect(alice.createdBy).toBe(await boris.id());
    const bob = list.find((r) => r.title === "Bob")!;
    expect(bob.values[coming.id] ?? false).toBe(false);
    expect(bob.values[guests.id] ?? null).toBeNull();
    expect(bob.values[meal.id] ?? null).toBeNull();

    expect((await boris.get(`/api/databases/${d.id}/form`)).json().form.responses).toBe(2);
  });

  it("refuse unknown options and give rows a title when none is asked", async () => {
    const { d, meal } = await signUps();
    const { form } = (await boris.put(`/api/databases/${d.id}/form`, { config: { questions: [{ propertyId: meal.id }] } })).json();
    expect((await anon.post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [meal.id]: "poisson" } })).statusCode).toBe(400);
    expect((await anon.post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [meal.id]: "meat" } })).statusCode).toBe(200);
    expect((await rows(d.id))[0]!.title).toBe("Réponse du 2026-12-11 14:30");
  });

  it("thank robots without writing anything", async () => {
    const { d, title } = await signUps();
    const { form } = (await boris.put(`/api/databases/${d.id}/form`, { config: { questions: [{ propertyId: title.id }] } })).json();
    const res = await anon.post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [title.id]: "Spam" }, website: "https://spam.example" });
    expect(res.statusCode).toBe(200);
    expect(await rows(d.id)).toHaveLength(0);
  });

  it("can be closed, protected by a password, and removed", async () => {
    const { d, title } = await signUps();
    const { form } = (await boris.put(`/api/databases/${d.id}/form`, { config: { questions: [{ propertyId: title.id }] } })).json();
    const answer = { now: NOW, answers: { [title.id]: "Alice" } };

    await boris.put(`/api/databases/${d.id}/form`, { accepting: false });
    expect((await anon.get(`/api/database-forms/${form.token}`)).json().accepting).toBe(false);
    const closed = await anon.post(`/api/database-forms/${form.token}`, answer);
    expect(closed.statusCode).toBe(410);
    expect(closed.json().message).toBe("Ce formulaire n'accepte plus de réponses.");

    await boris.put(`/api/databases/${d.id}/form`, { accepting: true, password: "club-1234" });
    expect((await anon.get(`/api/database-forms/${form.token}`)).statusCode).toBe(401);
    expect((await anon.post(`/api/database-forms/${form.token}/unlock`, { password: "faux-mot" })).statusCode).toBe(403);
    const unlocked = await anon.post(`/api/database-forms/${form.token}/unlock`, { password: "club-1234" });
    const cookie = unlocked.cookies.find((c) => c.name === "nootion_unlock")!;
    expect(cookie.path).toBe(`/api/database-forms/${form.token}`);
    const headers = { cookie: `nootion_unlock=${cookie.value}` };
    expect((await anon.request("POST", `/api/database-forms/${form.token}`, answer, headers)).statusCode).toBe(200);

    await boris.delete(`/api/databases/${d.id}/form`);
    expect((await anon.get(`/api/database-forms/${form.token}`)).statusCode).toBe(404);
    // The rows it made stay.
    expect(await rows(d.id)).toHaveLength(1);
  });

  it("are made only by the database's editors", async () => {
    const { d } = await signUps();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.put(`/api/databases/${d.id}/form`, {})).statusCode).toBe(404);
    expect((await alice.get(`/api/databases/${d.id}/form`)).statusCode).toBe(404);
  });

  it("can be turned off by administrators, and are listed for them", async () => {
    const { d } = await signUps();
    const { form } = (await boris.put(`/api/databases/${d.id}/form`, {})).json();
    const listed = (await boris.get("/api/admin/database-forms")).json().forms;
    expect(listed).toEqual([
      {
        databaseId: d.id,
        title: "Inscriptions",
        icon: null,
        url: form.url,
        author: "Boris",
        accepting: true,
        responses: 0,
        hasPassword: false,
        expired: false,
      },
    ]);

    await boris.put("/api/admin/settings", { databaseForms: false });
    expect((await anon.get(`/api/database-forms/${form.token}`)).statusCode).toBe(404);
    expect((await boris.get(`/api/databases/${d.id}/form`)).json().available).toBe(false);
    expect((await boris.put(`/api/databases/${d.id}/form`, {})).statusCode).toBe(403);

    await boris.put("/api/admin/settings", { databaseForms: true });
    expect((await anon.get(`/api/database-forms/${form.token}`)).statusCode).toBe(200);
  });

  it("stop when the database is in the trash", async () => {
    const { d } = await signUps();
    const { form } = (await boris.put(`/api/databases/${d.id}/form`, {})).json();
    await boris.delete(`/api/pages/${d.id}`);
    expect((await anon.get(`/api/database-forms/${form.token}`)).statusCode).toBe(404);
  });
});
