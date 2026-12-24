/**
 * A row opened beside the page adds a step to the history, so that the back button closes it. Each of these steps
 * holds how many there are since the page alone; one reached by its address (a link, another tab) holds nothing.
 */
const depthOf = (state: unknown): number => {
  const depth = (state as { peekDepth?: unknown } | null)?.peekDepth;
  return typeof depth === "number" && depth > 0 ? depth : 0;
};

/** The depth of the step a row is opened with, over the current one; undefined when the page alone isn't behind. */
export function peekDepth(shown: boolean, state: unknown): number | undefined {
  if (!shown) return 1;
  const depth = depthOf(state);
  return depth ? depth + 1 : undefined;
}

/** How many steps back closing the panel takes; 0 when the page alone isn't in the history. */
export const stepsToClose = depthOf;
