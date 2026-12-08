// The view usually lives in a popout window. Its nodes come from that window's
// realm, so `instanceof Node` or `instanceof HTMLElement` against the main
// window's classes is false for them. Check the node's shape instead.

/** Whether a value is a DOM node from any window. */
export const isNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { nodeType?: unknown }).nodeType === "number" &&
  typeof (value as { nodeName?: unknown }).nodeName === "string";

/** Whether a value is a DOM element from any window. */
export const isElement = (value: unknown): value is Element =>
  isNode(value) && value.nodeType === 1;

/**
 * Whether an undo or redo would edit a field other than the focused one.
 * Chromium keeps one undo history per window, so once the focused field has
 * nothing left to undo, the next undo edits another field that was typed into
 * earlier (the list search, a title, a field of another pane). Such a step is
 * stray when it touches Fragments (`root`): it targets a Fragments field, or
 * focus is inside Fragments. Undo that stays in the focused field, and undo
 * elsewhere in Obsidian, are not stray.
 */
export const strayHistoryEdit = (
  inputType: string,
  target: EventTarget | null,
  active: Element | null,
  root: Element,
): boolean => {
  if (inputType !== "historyUndo" && inputType !== "historyRedo") return false;
  if (target === active) return false;
  return (isNode(target) && root.contains(target)) || (active !== null && root.contains(active));
};
