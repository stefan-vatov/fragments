/** A single contiguous replacement turning one string into another. */
export interface TextChange {
  /** Offset in the previous text where the replaced range starts. */
  start: number;
  /** Offset in the previous text where the replaced range ends (exclusive). */
  end: number;
  /** Text that takes the place of `previous.slice(start, end)`. */
  insert: string;
}

/**
 * The smallest single-range edit from `previous` to `next`, found by trimming
 * the common prefix and suffix. Typing, deleting and pasting all produce one
 * contiguous change, so this is what an input event did to the text.
 */
export function textChange(previous: string, next: string): TextChange {
  const limit = Math.min(previous.length, next.length);
  let start = 0;
  while (start < limit && previous.charCodeAt(start) === next.charCodeAt(start)) start++;
  let suffix = 0;
  while (
    suffix < limit - start &&
    previous.charCodeAt(previous.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  )
    suffix++;
  return {
    start,
    end: previous.length - suffix,
    insert: next.slice(start, next.length - suffix),
  };
}

/**
 * Rewrite an element's text to `next` in place. Tokens already coloured by the
 * highlighter keep their spans; typed characters join the token they were typed
 * into until the next full highlight pass recolours the text.
 */
export function paintText(element: HTMLElement, next: string): void {
  const previous = element.textContent ?? "";
  if (previous === next) return;
  const change = textChange(previous, next);
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let inserted = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const start = offset;
    const end = offset + text.data.length;
    offset = end;
    if (end < change.start) continue;
    if (!inserted) {
      // The change starts inside this node, or right at its end: a change at a
      // token boundary joins the token before it.
      const to = Math.min(text.data.length, change.end - start);
      text.data = text.data.slice(0, change.start - start) + change.insert + text.data.slice(to);
      inserted = true;
    } else {
      // Later nodes lose the part of the replaced range they held.
      const to = Math.min(text.data.length, change.end - start);
      if (to > 0) text.data = text.data.slice(to);
    }
    if (end >= change.end) break;
  }
  if (!inserted) element.textContent = next;
}
