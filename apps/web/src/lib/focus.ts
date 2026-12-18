/**
 * Takes the focus out of the page when a full-screen preview (PDF, image) opens over it: the soft keyboard of a phone
 * closes, and typing no longer writes into the block that was being edited behind the preview.
 *
 * Tapping a block to preview it does not always move the focus: Safari, Firefox and the phones leave it in the editor
 * when a button is clicked, so the preview takes it out itself. Nothing is focused again when the preview closes, so
 * the caret does not come back in a block the reader did not tap.
 */
export function leaveEditor(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) focused.blur();
  // Firefox can leave the caret of an editable block in the page once it has lost the focus: drop it too.
  const selection = window.getSelection();
  const node = selection?.rangeCount ? selection.anchorNode : null;
  const element = node instanceof Element ? node : node?.parentElement;
  if (element?.closest("[contenteditable='true']")) selection!.removeAllRanges();
}
