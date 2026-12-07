import { describe, expect, it } from "vitest";
import { reorderOffsets } from "../src/reorder";

describe("reorderOffsets", () => {
  it("measures how far each row moved, in rows", () => {
    const before = new Map([
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 3],
    ]);
    // "d" was saved and moved to the top; the rows above it step down one.
    expect(
      reorderOffsets(before, [
        ["d", 0],
        ["a", 1],
        ["b", 2],
        ["c", 3],
      ]),
    ).toEqual([
      ["d", 3],
      ["a", -1],
      ["b", -1],
      ["c", -1],
    ]);
  });

  it("leaves out rows that kept their place or were shown on one side only", () => {
    const before = new Map([
      ["a", 0],
      ["b", 1],
      ["gone", 2],
    ]);
    expect(
      reorderOffsets(before, [
        ["a", 0],
        ["b", 1],
        ["new", 2],
      ]),
    ).toEqual([]);
    expect(reorderOffsets(new Map(), [["a", 0]])).toEqual([]);
  });
});
