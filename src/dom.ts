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
