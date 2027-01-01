import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseProperty } from "@nootion/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});

const upload = async (pageId: string, filename: string, type: string) => {
  const boundary = "----nootion";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`),
    Buffer.from(type === "application/pdf" ? "255044462d312e340a" : "89504e470d0a1a0a", "hex"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  const a = res.json().attachment as { id: string; url: string };
  return { ...a, name: filename };
};

async function setup() {
  const res = await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Trips" });
  const d: DatabaseData = res.json().database;
  const photo: DatabaseProperty = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Photo", type: "file", config: {} })).json().property;
  const row = (await boris.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "Lisbon" } })).json().row as { id: string };
  return { d, photo, row };
}

const getDb = async (id: string): Promise<DatabaseData> => (await boris.get(`/api/databases/${id}`)).json().database;
const page = async (id: string) => (await boris.get(`/api/pages/${id}`)).json().page;
const setCover = (dbId: string, prop: DatabaseProperty, on: boolean) =>
  boris.patch(`/api/databases/${dbId}/properties/${prop.id}`, { config: on ? { ...prop.config, cover: true } : {} });

describe("cover from a file column", () => {
  it("shows the column's first image before the cover set by hand, and gives it back when turned off", async () => {
    const { d, photo, row } = await setup();
    await boris.patch(`/api/pages/${row.id}`, { cover: "gradient:ocean", coverPosition: 30 });
    const pdf = await upload(row.id, "plan.pdf", "application/pdf");
    const png = await upload(row.id, "tram.png", "image/png");
    await boris.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [photo.id]: [{ id: pdf.id, name: pdf.name }, { id: png.id, name: png.name }] } });

    // Not yet: the column is an ordinary one.
    expect(await page(row.id)).toMatchObject({ cover: "gradient:ocean", coverProperty: null });

    expect((await setCover(d.id, photo, true)).statusCode).toBe(200);
    // The PDF is skipped: the cover is the first image.
    expect(await page(row.id)).toMatchObject({ cover: png.url, coverPosition: 30, coverProperty: { id: photo.id, name: "Photo" } });
    expect((await getDb(d.id)).rows[0].cover).toBe(png.url);
    expect((await boris.get(`/api/databases/${d.id}/rows/${row.id}`)).json().row.cover).toBe(png.url);

    // Without an image in the cell, the cover set by hand is back.
    const res = await boris.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [photo.id]: [{ id: pdf.id, name: pdf.name }] } });
    expect(res.json().row.cover).toBe("gradient:ocean");
    expect((await page(row.id)).cover).toBe("gradient:ocean");

    await boris.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [photo.id]: [{ id: png.id, name: png.name }] } });
    expect((await page(row.id)).cover).toBe(png.url);
    // Turned off, nothing was lost.
    expect((await setCover(d.id, photo, false)).statusCode).toBe(200);
    expect(await page(row.id)).toMatchObject({ cover: "gradient:ocean", coverProperty: null });
  });

  it("is one file column at most", async () => {
    const { d, photo } = await setup();
    const other: DatabaseProperty = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Scan", type: "file", config: { cover: true } })).json().property;
    expect(other.config.cover).toBe(true);
    await setCover(d.id, photo, true);
    const props = (await getDb(d.id)).properties;
    expect(props.find((p) => p.id === photo.id)?.config.cover).toBe(true);
    expect(props.find((p) => p.id === other.id)?.config.cover).toBeUndefined();

    // Other types don't keep it, nor does a copy or a column that stops being a file column.
    const text: DatabaseProperty = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Note", type: "text", config: { cover: true } })).json().property;
    expect(text.config.cover).toBeUndefined();
    const copy = (await boris.post(`/api/databases/${d.id}/properties/${photo.id}/duplicate`, { name: "Photo 2" })).json().property as DatabaseProperty;
    expect(copy.config.cover).toBeUndefined();
    const retyped = (await boris.patch(`/api/databases/${d.id}/properties/${photo.id}`, { type: "text" })).json().property as DatabaseProperty;
    expect(retyped.config.cover).toBeUndefined();
  });

  it("shows on public pages through the link, as the row's other files", async () => {
    const { d, photo, row } = await setup();
    const png = await upload(row.id, "tram.png", "image/png");
    await boris.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [photo.id]: [{ id: png.id, name: png.name }] } });
    await setCover(d.id, photo, true);
    const link = (await boris.put(`/api/pages/${d.id}/public-link`, {})).json().link;
    const visitor = new Client(app);
    const pub = (await visitor.get(`/api/public/${link.token}/pages/${row.id}`)).json().page;
    expect(pub.cover).toBe(`/api/public/${link.token}/attachments/${png.id}`);
    expect((await visitor.get(pub.cover)).statusCode).toBe(200);
    const data = (await visitor.get(`/api/public/${link.token}/databases/${d.id}`)).json().database as DatabaseData;
    expect(data.rows[0].cover).toBe(png.url);
  });
});
