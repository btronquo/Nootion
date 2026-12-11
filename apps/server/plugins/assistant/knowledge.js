// "assistant" plugin: the index behind questions on everything one can read. Pages are cut into passages, kept in
// the plugin's folder with, when the administrator chose a service for it, a vector of each passage's meaning
// (embeddings). A question finds the passages closest to it, by words and by meaning, among the pages its author may
// read; the model answers from them and cites the pages.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/** Services that compute embeddings: their default address and model. */
export const EMBEDDERS = {
  ollama: { name: "Ollama", url: "http://localhost:11434", model: "nomic-embed-text", key: false },
  openai: { name: "OpenAI", url: "https://api.openai.com/v1", model: "text-embedding-3-small", key: true },
  mistral: { name: "Mistral AI", url: "https://api.mistral.ai/v1", model: "mistral-embed", key: true },
  voyage: { name: "Voyage AI", url: "https://api.voyageai.com/v1", model: "voyage-4", key: true },
};

/** Length of a passage (characters), and how many a page gives at most. */
export const CHUNK = 1200;
const MAX_CHUNKS = 60;
/** Passages sent with a question, and their total length at most. */
export const MAX_SOURCES_CHUNKS = 10;
export const MAX_CONTEXT = 14_000;
/** Passages embedded per request. */
const BATCH = 32;
const FORMAT = 1;

/** Cuts a page's text into passages of about CHUNK characters, at paragraph (else sentence, else word) boundaries. */
export function chunkText(text) {
  const clean = String(text ?? "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!clean) return [];
  const pieces = [];
  for (const para of clean.split(/\n\n/)) {
    if (para.length <= CHUNK) {
      pieces.push(para);
      continue;
    }
    // A long paragraph: by sentences, and a sentence longer than a passage by words.
    let current = "";
    for (const sentence of para.split(/(?<=[.!?…])\s+/)) {
      const parts = sentence.length > CHUNK ? sentence.match(new RegExp(`[\\s\\S]{1,${CHUNK}}(?=\\s|$)|[\\s\\S]{1,${CHUNK}}`, "g")) : [sentence];
      for (const part of parts) {
        if (current && current.length + part.length + 1 > CHUNK) {
          pieces.push(current);
          current = "";
        }
        current = current ? `${current} ${part}` : part;
      }
    }
    if (current) pieces.push(current);
  }
  // Short paragraphs are put together.
  const chunks = [];
  let current = "";
  for (const p of pieces) {
    if (current && current.length + p.length + 2 > CHUNK) {
      chunks.push(current);
      current = "";
      if (chunks.length >= MAX_CHUNKS) return chunks;
    }
    current = current ? `${current}\n\n${p}` : p;
  }
  if (current && chunks.length < MAX_CHUNKS) chunks.push(current);
  return chunks;
}

/** Words of a text for the search by words: lower case, without accents, a plural "s" dropped. */
export function words(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && w.length < 40)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

const toBase64 = (vector) => Buffer.from(new Float32Array(vector).buffer).toString("base64");
const fromBase64 = (s) => {
  const b = Buffer.from(s, "base64");
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
};

function normalize(v) {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

function dot(a, b) {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

/**
 * Asks the chosen service for the embeddings of some texts ("document" when indexing, "query" for a question).
 * Returns one vector per text.
 */
export async function embed(nootion, cfg, texts, kind) {
  const service = EMBEDDERS[cfg.service];
  let url;
  let payload;
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (cfg.service === "ollama") {
    url = `${cfg.base}/api/embed`;
    payload = { model: cfg.model, input: texts };
  } else {
    url = `${cfg.base}/embeddings`;
    payload = { model: cfg.model, input: texts };
    if (cfg.service === "voyage") payload.input_type = kind;
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  }
  const res = await nootion.net.request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    allowPrivate: cfg.private,
    timeoutMs: 120_000,
    maxBytes: 64 * 1024 * 1024,
  });
  const raw = res.body ? res.body.toString("utf8") : "";
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Said below.
  }
  if (!res.ok) {
    const message = json?.error?.message ?? json?.error ?? json?.detail ?? json?.message;
    throw new Error(typeof message === "string" && message ? `${message} (HTTP ${res.status})` : `HTTP ${res.status}`);
  }
  const vectors =
    cfg.service === "ollama"
      ? json?.embeddings
      : json?.data
          ?.slice()
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
          .map((d) => d.embedding);
  if (!Array.isArray(vectors) || vectors.length !== texts.length || !vectors.every((v) => Array.isArray(v) && v.length)) {
    throw new Error(`${service?.name ?? cfg.service}: unexpected answer`);
  }
  return vectors.map((v) => normalize(v));
}

/**
 * The index: passages of every page, and their vectors when a service computes them. Kept in memory and in a file
 * of the plugin's folder; brought up to date by `step()`, called every few seconds.
 */
export function createKnowledge(nootion, cfg) {
  const file = path.join(nootion.dataDir, "knowledge.json");
  // What the vectors were computed with: another service or model starts them again.
  const signature = cfg ? `${cfg.service}:${cfg.model}:${cfg.base}` : "";
  /** pageId → { title, icon, kind, workspaceId, updatedAt, hash, chunks: [{ text, words: Map, length, vector? }] } */
  const pages = new Map();
  let cursor = null;
  let lastFull = 0;
  let dirty = false;
  let error = null;
  let busy = false;

  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (saved.format === FORMAT) {
      cursor = saved.cursor ?? null;
      lastFull = saved.lastFull ?? 0;
      const sameVectors = saved.signature === signature;
      for (const [id, p] of Object.entries(saved.pages ?? {})) {
        pages.set(id, {
          ...p,
          chunks: p.chunks.map((c) => ({ ...counted(c.text, p.title), vector: sameVectors && c.vector ? fromBase64(c.vector) : null })),
        });
      }
    }
  } catch {
    // No index yet: built from the start.
  }

  function counted(text, title) {
    const list = words(`${title}\n${text}`);
    const map = new Map();
    for (const w of list) map.set(w, (map.get(w) ?? 0) + 1);
    return { text, words: map, length: list.length };
  }

  function save() {
    if (!dirty) return;
    const out = {};
    for (const [id, p] of pages) {
      out[id] = {
        title: p.title,
        icon: p.icon,
        kind: p.kind,
        workspaceId: p.workspaceId,
        updatedAt: p.updatedAt,
        hash: p.hash,
        chunks: p.chunks.map((c) => ({ text: c.text, ...(c.vector ? { vector: toBase64(c.vector) } : {}) })),
      };
    }
    try {
      fs.mkdirSync(nootion.dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ format: FORMAT, signature, cursor, lastFull, pages: out }));
      fs.renameSync(tmp, file);
      dirty = false;
    } catch (e) {
      nootion.log.warn(`index not saved: ${e instanceof Error ? e.message : e}`);
    }
  }

  function put(page) {
    const text = page.text ?? "";
    const hash = createHash("sha1").update(`${page.title}\n${text}`).digest("base64");
    const known = pages.get(page.id);
    if (known && known.hash === hash) {
      known.updatedAt = page.updatedAt;
      known.icon = page.icon;
      return;
    }
    const chunks = chunkText(text);
    // A page with a title only is still found by it.
    if (!chunks.length && page.title.trim()) chunks.push("");
    pages.set(page.id, {
      title: page.title,
      icon: page.icon ?? null,
      kind: page.kind,
      workspaceId: page.workspaceId,
      updatedAt: page.updatedAt,
      hash,
      chunks: chunks.map((c) => ({ ...counted(c, page.title), vector: null })),
    });
    dirty = true;
  }

  /** Passages still waiting for their vector. */
  function waiting(max) {
    const out = [];
    if (!cfg) return out;
    for (const [id, p] of pages) {
      for (const c of p.chunks) {
        if (!c.vector) out.push({ id, title: p.title, chunk: c });
        if (out.length >= max) return out;
      }
    }
    return out;
  }

  /** New and changed pages, and now and then the trash: quick, nothing leaves the server. */
  function sync() {
    for (let round = 0; round < 20; round++) {
      const changed = nootion.content.changed(cursor, 500);
      for (const p of changed) put(p);
      if (changed.length) {
        const last = changed[changed.length - 1];
        cursor = { updatedAt: last.updatedAt, id: last.id };
        dirty = true;
      }
      if (changed.length < 500) break;
    }
    // Pages put in the trash, or changed without their date moving: checked again every hour.
    if (Date.now() - lastFull > 3_600_000) {
      const live = new Set(nootion.content.ids());
      for (const id of [...pages.keys()]) {
        if (!live.has(id)) {
          pages.delete(id);
          dirty = true;
        }
      }
      let after = null;
      for (;;) {
        const batch = nootion.content.changed(after, 1000);
        for (const p of batch) put(p);
        if (batch.length < 1000) break;
        after = { updatedAt: batch[batch.length - 1].updatedAt, id: batch[batch.length - 1].id };
      }
      lastFull = Date.now();
      dirty = true;
    }
  }

  /** One round of work: the pages, then a few batches of vectors (one round at a time). */
  async function step({ embed: withVectors = true } = {}) {
    sync();
    if (!cfg || !withVectors || busy) return save();
    busy = true;
    try {
      for (let round = 0; round < 8; round++) {
        const todo = waiting(BATCH);
        if (!todo.length) break;
        try {
          const vectors = await embed(
            nootion,
            cfg,
            todo.map((t) => `${t.title}\n${t.chunk.text}`.slice(0, 4000)),
            "document",
          );
          todo.forEach((t, i) => (t.chunk.vector = vectors[i]));
          error = null;
          dirty = true;
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
          break;
        }
      }
    } finally {
      busy = false;
      save();
    }
  }

  function status() {
    sync();
    let chunks = 0;
    let vectors = 0;
    for (const p of pages.values()) {
      chunks += p.chunks.length;
      for (const c of p.chunks) if (c.vector) vectors++;
    }
    return { pages: pages.size, chunks, vectors, meaning: !!cfg, ready: !cfg || vectors >= chunks, error };
  }

  /** Passages by words (BM25), best first: [{ id, chunk, score }]. */
  function byWords(question, max) {
    const terms = [...new Set(words(question))];
    if (!terms.length) return [];
    let total = 0;
    let count = 0;
    const df = new Map(terms.map((t) => [t, 0]));
    for (const p of pages.values()) {
      for (const c of p.chunks) {
        total += c.length;
        count++;
        for (const t of terms) if (c.words.has(t)) df.set(t, df.get(t) + 1);
      }
    }
    if (!count) return [];
    const avg = total / count || 1;
    const idf = new Map(terms.map((t) => [t, Math.log(1 + (count - df.get(t) + 0.5) / (df.get(t) + 0.5))]));
    const found = [];
    for (const [id, p] of pages) {
      for (const c of p.chunks) {
        let score = 0;
        for (const t of terms) {
          const f = c.words.get(t);
          if (!f) continue;
          score += (idf.get(t) * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (c.length / avg)));
        }
        if (score > 0) found.push({ id, chunk: c, score });
      }
    }
    return found.sort((a, b) => b.score - a.score).slice(0, max);
  }

  /** Passages by meaning, closest first. */
  async function byMeaning(question, max) {
    if (!cfg) return [];
    const [q] = await embed(nootion, cfg, [question.slice(0, 4000)], "query");
    const found = [];
    for (const [id, p] of pages) for (const c of p.chunks) if (c.vector) found.push({ id, chunk: c, score: dot(q, c.vector) });
    found.sort((a, b) => b.score - a.score);
    // The closest passage is always somewhat close: only those nearly as close as it are kept.
    const best = found[0]?.score ?? 0;
    return found.filter((f) => f.score >= best * 0.8).slice(0, max);
  }

  /**
   * The passages to answer a question with, from pages the user may read: both lists merged by rank (reciprocal rank
   * fusion), a few per page. Returns { sources: [{ n, id, title, icon }], passages: [{ n, text }], meaningError }.
   */
  async function search(userId, question) {
    const lists = [byWords(question, 80)];
    let meaningError = null;
    try {
      const m = await byMeaning(question, 80);
      if (m.length) lists.push(m);
    } catch (e) {
      meaningError = e instanceof Error ? e.message : String(e);
    }
    const scores = new Map();
    for (const list of lists) {
      list.forEach((hit, rank) => {
        const s = scores.get(hit.chunk) ?? { id: hit.id, chunk: hit.chunk, score: 0 };
        s.score += 1 / (60 + rank);
        scores.set(hit.chunk, s);
      });
    }
    const ranked = [...scores.values()].sort((a, b) => b.score - a.score);
    // Only what the person may read, checked now (rights change without the page being written).
    const allowed = new Set(nootion.pages.readable(userId, [...new Set(ranked.map((r) => r.id))]));
    const perPage = new Map();
    const chosen = [];
    let length = 0;
    for (const r of ranked) {
      if (!allowed.has(r.id) || !pages.has(r.id)) continue;
      const n = perPage.get(r.id) ?? 0;
      if (n >= 3) continue;
      const text = r.chunk.text || "";
      if (length + text.length > MAX_CONTEXT && chosen.length) continue;
      perPage.set(r.id, n + 1);
      chosen.push(r);
      length += text.length;
      if (chosen.length >= MAX_SOURCES_CHUNKS) break;
    }
    const numbers = new Map();
    const sources = [];
    for (const r of chosen) {
      if (numbers.has(r.id)) continue;
      const p = pages.get(r.id);
      numbers.set(r.id, sources.length + 1);
      sources.push({ n: sources.length + 1, id: r.id, title: p.title, icon: p.icon ?? null, kind: p.kind });
    }
    // The passages of a page together, in the page's order.
    const passages = sources.map((s) => {
      const p = pages.get(s.id);
      const mine = chosen.filter((r) => r.id === s.id).map((r) => r.chunk);
      const text = p.chunks
        .filter((c) => mine.includes(c))
        .map((c) => c.text)
        .filter(Boolean)
        .join("\n[…]\n");
      return { n: s.n, title: s.title, text };
    });
    return { sources, passages, meaningError };
  }

  return { step, status, search, save, _pages: pages };
}
