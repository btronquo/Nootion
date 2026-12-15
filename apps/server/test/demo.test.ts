import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { DEMO_TEXTS } from "../src/demo-texts.js";
import { inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** Every English text of the demo page: the second argument of each L("français", "English") in demo.ts. */
function demoEnglishTexts(): string[] {
  const source = ts.createSourceFile("demo.ts", readFileSync(join(__dirname, "../src/demo.ts"), "utf8"), ts.ScriptTarget.Latest, true);
  const texts = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "L") {
      const en = node.arguments[1];
      expect(en && ts.isStringLiteralLike(en), `L() takes plain texts: ${node.getText()}`).toBe(true);
      texts.add((en as ts.StringLiteralLike).text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...texts];
}

describe("demo page", () => {
  it("is given on a user's first visit only, with a database, a subpage and images", async () => {
    const app = await makeApp(undefined, { DEMO_PAGE: "true" });
    const boris = await setupAdmin(app);
    await boris.get("/api/home");
    await boris.get("/api/home");
    const ws = await boris.personalWorkspace();
    const tree = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages as { id: string; title: string; parentId: string | null; kind: string }[];
    const roots = tree.filter((p) => !p.parentId);
    expect(roots.map((p) => p.title)).toEqual(["Découvrir Nootion"]);
    const demo = roots[0]!.id;

    const content = (await boris.get(`/api/pages/${demo}/content`)).json().content as { content: { type: string; attrs?: Record<string, unknown> }[] };
    const types = JSON.stringify(content);
    for (const type of [
      "callout",
      "tableOfContents",
      "details",
      "table",
      "codeBlock",
      "columns",
      "buttonBlock",
      "databaseBlock",
      "calendarBlock",
      "chart",
      "metric",
      "progressBar",
      "countdown",
      "pomodoro",
      "habitTracker",
      "clock",
      "weather",
      "quoteOfDay",
      "imageCarousel",
    ])
      expect(types).toContain(`"type":"${type}"`);

    const dbBlock = content.content.find((n) => n.type === "databaseBlock")!;
    const database = (await boris.get(`/api/databases/${dbBlock.attrs!.pageId}`)).json().database;
    expect(database.rows).toHaveLength(8);
    expect(database.views.map((v: { type: string }) => v.type)).toEqual(["table", "board", "calendar", "timeline", "gallery", "list"]);

    const carousel = content.content.find((n) => n.type === "imageCarousel")!;
    const images = carousel.attrs!.images as string[];
    expect(images).toHaveLength(3);
    const img = await boris.get(images[0]!);
    expect(img.statusCode).toBe(200);
    expect(img.headers["content-type"]).toBe("image/png");

    // Asked again: a second copy.
    expect((await boris.post("/api/demo", {})).statusCode).toBe(200);
    const again = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages.filter((p: { parentId: string | null }) => !p.parentId);
    expect(again).toHaveLength(2);
  });

  it("is translated into every language of the interface", async () => {
    const english = demoEnglishTexts();
    expect(english.length).toBeGreaterThan(50);
    for (const [locale, texts] of Object.entries(DEMO_TEXTS)) {
      expect(
        english.filter((text) => !texts[text]),
        locale,
      ).toEqual([]);
      expect(
        Object.keys(texts).filter((text) => !english.includes(text)),
        `${locale}: no longer on the page`,
      ).toEqual([]);
    }

    const app = await makeApp(undefined, { DEMO_PAGE: "true" });
    const boris = await setupAdmin(app);
    const anna = await inviteUser(app, boris, { name: "Anna", email: "anna@example.com", password: "motdepasse-anna", locale: "de" });
    await anna.get("/api/home");
    const ws = await anna.personalWorkspace();
    const roots = (await anna.get(`/api/workspaces/${ws}/pages`)).json().pages.filter((p: { parentId: string | null }) => !p.parentId);
    expect(roots.map((p: { title: string }) => p.title)).toEqual(["Nootion entdecken"]);
    const content = JSON.stringify((await anna.get(`/api/pages/${roots[0].id}/content`)).json().content);
    expect(content).toContain("Lebendige Blöcke für ein Dashboard");
    // Found again as the demo page (the guided tour opens it).
    expect((await anna.get("/api/onboarding")).json().demoPageId).toBe(roots[0].id);
  });
});
