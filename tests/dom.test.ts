import { describe, expect, it } from "vitest";
import { isElement, isNode } from "../src/dom";

describe("cross-window node checks", () => {
  it("recognises nodes and elements from another window", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const other = frame.contentDocument as Document;
    const element = other.createElement("div");
    const text = other.createTextNode("x");
    // The reason the helpers exist: the main window's classes reject these.
    expect(element instanceof HTMLElement).toBe(false);
    expect(isNode(element)).toBe(true);
    expect(isElement(element)).toBe(true);
    expect(isNode(text)).toBe(true);
    expect(isElement(text)).toBe(false);
    frame.remove();
  });

  it("rejects values that are not nodes", () => {
    for (const value of [null, undefined, 1, "div", {}, { nodeType: 1 }, window])
      expect(isNode(value)).toBe(false);
    expect(isElement({ nodeType: 1, nodeName: "DIV" })).toBe(true);
    expect(isElement(document.createElement("span"))).toBe(true);
  });
});
