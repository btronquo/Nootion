import { useCallback, useEffect, useRef, useState } from "react";

/** How long the typing stops before the title is saved. */
const SAVE_DELAY_MS = 400;

/**
 * Saves a title as it is typed: a moment after the last key, one request at a time so that they can't arrive out of
 * order, and always ending with the last words typed.
 */
export class TitleSaver {
  private waiting: string | null = null;
  private sending = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private send: (title: string) => Promise<unknown>) {}

  /** Whether what was typed isn't all saved yet: the title known to the server is then behind the field. */
  get busy() {
    return this.sending || this.waiting !== null;
  }

  type(title: string) {
    this.waiting = title;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  /** Saves what is waiting without further delay (the page is being left). */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    // The request under way calls this again once answered.
    if (this.sending || this.waiting === null) return;
    const title = this.waiting;
    this.waiting = null;
    this.sending = true;
    try {
      await this.send(title);
    } finally {
      this.sending = false;
      if (this.waiting !== null) void this.flush();
    }
  }
}

/**
 * The title field of a page: follows the page's title when it changes elsewhere, but never while it is being typed,
 * when the answer to an earlier save would put back an older title over the newer one.
 */
export function useTitleDraft(saved: string, save: (title: string) => Promise<unknown>) {
  const [title, setTitle] = useState(saved);
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  const [saver] = useState(() => new TitleSaver((value) => latest.current(value)));

  useEffect(() => {
    if (!saver.busy) setTitle(saved);
  }, [saver, saved]);
  useEffect(() => () => void saver.flush(), [saver]);

  const type = useCallback(
    (value: string) => {
      setTitle(value);
      saver.type(value);
    },
    [saver],
  );
  return [title, type] as const;
}
