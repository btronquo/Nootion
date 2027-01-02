import type { BlockPreview } from "@nootion/shared";
import { api } from "../lib/api";

/**
 * The previews of references asked for together (the references of a page, as it opens or every little while) go in
 * one request: each reference asks for its own, and they are sent as one once the current ones are all asked.
 */
interface Waiting {
  target: string;
  page: string | null;
  resolve: (b: BlockPreview) => void;
  reject: (e: Error) => void;
}

let waiting: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/** At most this many in one request (the server's limit). */
const BATCH = 500;

export class BlockNotFound extends Error {}

async function send(batch: Waiting[]) {
  try {
    const refs = batch.map((w) => ({ target: w.target, page: w.page }));
    const { blocks } = await api<{ blocks: Record<string, BlockPreview | null> }>("/blocks/previews", { method: "POST", body: { refs } });
    for (const w of batch) {
      const b = blocks[`${w.target} ${w.page ?? ""}`];
      if (b) w.resolve(b);
      else w.reject(new BlockNotFound("not found"));
    }
  } catch (e) {
    for (const w of batch) w.reject(e instanceof Error ? e : new Error(String(e)));
  }
}

function flush() {
  timer = null;
  const all = waiting;
  waiting = [];
  for (let i = 0; i < all.length; i += BATCH) void send(all.slice(i, i + BATCH));
}

/** What a reference shows: rejects with BlockNotFound when the user can't read the block, or it was deleted. */
export function loadBlockPreview(target: string, page: string | null): Promise<BlockPreview> {
  return new Promise((resolve, reject) => {
    waiting.push({ target, page, resolve, reject });
    timer ??= setTimeout(flush, 20);
  });
}
