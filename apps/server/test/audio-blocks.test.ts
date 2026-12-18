import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { blockAttachmentId, isPlayableAudio, nextAudioSpeed } from "@nootion/shared";
import { uploadedMimeType } from "../src/attachments.js";
import { parseHtml } from "../src/html-in.js";
import { parseMarkdown, checkContent, type ImportedFile } from "../src/markdown-in.js";
import { toMarkdown } from "../src/markdown.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

const ID = "6f1c1f5e-1d2b-4c3a-9e8f-0123456789ab";
const sound: ImportedFile = { url: `/api/attachments/${ID}`, name: "Interview.m4a", size: 2048, mimeType: "audio/mp4" };
const links = {
  page: () => null,
  file: (target: string) => (decodeURIComponent(target).endsWith("Interview.m4a") ? sound : null),
};

describe("audio files", () => {
  it("are recognized by their type, or by their name when the browser gave none", () => {
    for (const type of ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm", "audio/flac"])
      expect(isPlayableAudio(type, "x"), type).toBe(true);
    expect(isPlayableAudio("application/octet-stream", "memo.M4A")).toBe(true);
    expect(isPlayableAudio("", "memo.wav")).toBe(true);
    expect(isPlayableAudio("audio/midi", "song.mid")).toBe(false);
    expect(isPlayableAudio("application/pdf", "memo.mp3")).toBe(false);
    expect(isPlayableAudio("video/mp4", "clip.mp4")).toBe(false);
  });

  it("go through the speeds and back to normal", () => {
    const seen = [1];
    for (let i = 0; i < 6; i++) seen.push(nextAudioSpeed(seen.at(-1)!));
    expect(seen).toEqual([1, 1.25, 1.5, 1.75, 2, 0.75, 1]);
    expect(nextAudioSpeed(3)).toBe(1);
  });

  it("are kept under a sound's type when uploaded without one", () => {
    expect(uploadedMimeType("application/octet-stream", "memo.m4a")).toBe("audio/mp4");
    expect(uploadedMimeType("", "memo.WAV")).toBe("audio/wav");
    expect(uploadedMimeType("audio/x-m4a", "memo.m4a")).toBe("audio/x-m4a");
    expect(uploadedMimeType("application/octet-stream", "report.bin")).toBe("application/octet-stream");
    expect(uploadedMimeType(undefined, "notes")).toBe("application/octet-stream");
  });

  it("are the attached file of an audio block (deleted with it)", () => {
    expect(blockAttachmentId({ type: "audio", attrs: { src: `/api/attachments/${ID}` } })).toBe(ID);
  });
});

describe("audio blocks in imports and exports", () => {
  it("come from a sound linked alone on its line in Markdown, and go back to a link", () => {
    const doc = parseMarkdown("Notes\n\n[Interview](Interview.m4a)\n", { links });
    expect(doc.content).toContainEqual({ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } });
    const md = toMarkdown(doc, { file: () => "files/Interview.m4a", page: () => null });
    expect(md).toContain("[🎧 Interview.m4a](files/Interview.m4a)");
  });

  it("come from <audio> tags and from the file blocks of an HTML export", () => {
    const tag = parseHtml(`<body><audio controls src="Interview.m4a"></audio></body>`, { links });
    expect(tag.doc.content).toContainEqual({ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } });
    const figure = parseHtml(`<body><figure id="a1"><div class="source"><a href="Page%20abc/Interview.m4a">Interview.m4a</a></div></figure></body>`, {
      links,
    });
    expect(figure.doc.content).toEqual([{ type: "audio", attrs: { src: sound.url, name: "Interview.m4a" } }]);
  });

  it("come from the audio blocks of other tools, while other formats stay files", async () => {
    const { blocksToDoc } = await import("../src/notion/blocks.js");
    const block = (id: string, type: string, data: Record<string, unknown>) => ({ object: "block", id, type, has_children: false, [type]: data }) as never;
    const types: Record<string, string> = { "memo.m4a": "audio/mp4", "song.mid": "audio/midi" };
    const doc = await blocksToDoc(
      [
        block("a1", "audio", { type: "file", file: { url: "https://files.example/abc/memo.m4a?X-Amz=1" }, name: "memo.m4a", caption: [] }),
        block("a2", "audio", { type: "file", file: { url: "https://files.example/abc/song.mid?X-Amz=1" }, name: "song.mid", caption: [] }),
        block("a3", "audio", { type: "external", external: { url: "https://example.org/podcast.mp3" }, caption: [] }),
      ],
      {
        pageFor: () => null,
        saveFile: async (_url, name) => ({ url: `/api/attachments/${ID}`, name, size: 10, mimeType: types[name] ?? "application/octet-stream" }),
        note: () => {},
      },
    );
    expect(doc.content?.[0]).toEqual({ type: "audio", attrs: { src: `/api/attachments/${ID}`, name: "memo.m4a" } });
    expect(doc.content?.[1]?.type).toBe("fileAttachment");
    expect(doc.content?.[2]?.type).toBe("paragraph");
  });

  it("are accepted in content sent through the API", () => {
    const doc = checkContent({ type: "doc", content: [{ type: "audio", attrs: { src: `/api/attachments/${ID}`, name: "memo.m4a" } }] }, "u1");
    expect(doc.content?.[0]?.type).toBe("audio");
  });
});

describe("serving sounds", () => {
  let app: FastifyInstance;
  let boris: Client;
  let page: string;

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    page = await boris.createPage(await boris.personalWorkspace(), "Interviews");
  });

  async function upload(name: string, type: string) {
    const boundary = "----nootion";
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
      Buffer.alloc(4096, 1),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await boris.request("POST", `/api/pages/${page}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().attachment as { id: string; mimeType: string; url: string };
  }

  it("plays .m4a and .wav inline, by parts, instead of downloading them", async () => {
    for (const [name, type] of [
      ["memo.m4a", "audio/x-m4a"],
      ["memo.m4a", "audio/mp4"],
      ["memo.wav", "audio/wav"],
      ["memo.wav", "audio/x-wav"],
    ] as const) {
      const a = await upload(name, type);
      const res = await boris.request("GET", a.url, undefined, { range: "bytes=0-99" });
      expect(res.statusCode, `${name} ${type}`).toBe(206);
      expect(res.headers["content-type"]).toBe(type);
      expect(res.headers["content-disposition"]).toMatch(/^inline/);
      expect(res.headers["content-range"]).toBe("bytes 0-99/4096");
    }
  });

  it("keeps a sound sent without a type as a sound", async () => {
    const a = await upload("memo.m4a", "application/octet-stream");
    expect(a.mimeType).toBe("audio/mp4");
    const res = await boris.get(a.url);
    expect(res.headers["content-type"]).toBe("audio/mp4");
    expect(res.headers["content-disposition"]).toMatch(/^inline/);
  });
});
