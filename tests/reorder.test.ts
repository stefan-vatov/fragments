import { describe, expect, it } from "vitest";
import { reorderOffsets, translateYOf } from "../src/reorder";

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

describe("translateYOf", () => {
  it("reads the vertical offset of a computed transform", () => {
    expect(translateYOf("none")).toBe(0);
    expect(translateYOf("")).toBe(0);
    expect(translateYOf("matrix(1, 0, 0, 1, 0, 32.7)")).toBe(32.7);
    expect(translateYOf("matrix(1, 0, 0, 1, 4, -88)")).toBe(-88);
    expect(translateYOf("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 12.5, 0, 1)")).toBe(12.5);
    expect(translateYOf("translateY(10px)")).toBe(0);
  });
});
