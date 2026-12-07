import { describe, expect, it } from "vitest";
import { textChange } from "../src/overlay";

const apply = (previous: string, next: string): string => {
  const change = textChange(previous, next);
  return previous.slice(0, change.start) + change.insert + previous.slice(change.end);
};

describe("text change", () => {
  it("describes a typed character as an insertion at the caret", () => {
    expect(textChange("const a = 1;", "const a = 12;")).toEqual({
      start: 11,
      end: 11,
      insert: "2",
    });
  });

  it("describes a deletion as an empty replacement", () => {
    expect(textChange("abcdef", "abef")).toEqual({ start: 2, end: 4, insert: "" });
  });

  it("describes a paste over a selection as one replacement", () => {
    expect(textChange("one two three", "one 2 three")).toEqual({ start: 4, end: 7, insert: "2" });
  });

  it("covers identical, emptied and filled text", () => {
    expect(textChange("same", "same")).toEqual({ start: 4, end: 4, insert: "" });
    expect(textChange("gone", "")).toEqual({ start: 0, end: 4, insert: "" });
    expect(textChange("", "new")).toEqual({ start: 0, end: 0, insert: "new" });
  });

  it("never lets the prefix and suffix overlap on repeated characters", () => {
    expect(textChange("aa", "aaa")).toEqual({ start: 2, end: 2, insert: "a" });
    expect(textChange("aaa", "aa")).toEqual({ start: 2, end: 3, insert: "" });
    for (const [previous, next] of [
      ["abab", "ab"],
      ["x\n\n", "x\n\n\n"],
      ["\n", ""],
      ["abc", "xyz"],
    ] as const)
      expect(apply(previous, next)).toBe(next);
  });
});
