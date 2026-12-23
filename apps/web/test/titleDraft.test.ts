import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TitleSaver } from "../src/lib/titleDraft";

describe("saving a title while it is typed", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A server that answers after a while. */
  const slow = (ms: number) => {
    const sent: string[] = [];
    let under = 0;
    let most = 0;
    const send = async (title: string) => {
      sent.push(title);
      most = Math.max(most, ++under);
      await new Promise((r) => setTimeout(r, ms));
      under--;
    };
    return { sent, send, most: () => most };
  };

  it("waits for the typing to stop", async () => {
    const { sent, send } = slow(10);
    const saver = new TitleSaver(send);
    saver.type("a");
    await vi.advanceTimersByTimeAsync(300);
    saver.type("ab");
    await vi.advanceTimersByTimeAsync(300);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(sent).toEqual(["ab"]);
    expect(saver.busy).toBe(false);
  });

  it("stays busy, and sends one request at a time, when typing goes on during a save", async () => {
    const { sent, send, most } = slow(1200);
    const saver = new TitleSaver(send);
    saver.type("alpha");
    await vi.advanceTimersByTimeAsync(600);
    saver.type("alpha beta");
    await vi.advanceTimersByTimeAsync(500);
    expect(sent).toEqual(["alpha"]);
    await vi.advanceTimersByTimeAsync(600);
    expect(sent).toEqual(["alpha", "alpha beta"]);
    expect(saver.busy).toBe(true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(saver.busy).toBe(false);
    expect(most()).toBe(1);
  });

  it("saves at once when the page is left", async () => {
    const { sent, send } = slow(10);
    const saver = new TitleSaver(send);
    saver.type("alpha");
    void saver.flush();
    expect(sent).toEqual(["alpha"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual(["alpha"]);
  });
});
