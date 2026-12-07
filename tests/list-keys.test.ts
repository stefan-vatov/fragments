import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { listKeyTarget } from "../src/list-keys";

const target = (key: string, position: number, count = 10, page = 4) =>
  Option.getOrNull(listKeyTarget(key, position, count, page));

describe("list key targets", () => {
  it("steps with the arrows and stops at the ends", () => {
    expect(target("ArrowDown", 0)).toBe(1);
    expect(target("ArrowUp", 5)).toBe(4);
    expect(target("ArrowUp", 0)).toBeNull();
    expect(target("ArrowDown", 9)).toBeNull();
  });

  it("jumps to the first and last rows", () => {
    expect(target("Home", 6)).toBe(0);
    expect(target("End", 2)).toBe(9);
    expect(target("Home", 0)).toBeNull();
    expect(target("End", 9)).toBeNull();
  });

  it("pages by the visible row count and clamps to the ends", () => {
    expect(target("PageDown", 0)).toBe(4);
    expect(target("PageDown", 7)).toBe(9);
    expect(target("PageUp", 6)).toBe(2);
    expect(target("PageUp", 2)).toBe(0);
    expect(target("PageDown", 9)).toBeNull();
    expect(target("PageUp", 0)).toBeNull();
    // A viewport shorter than one row still moves one row per page.
    expect(target("PageDown", 3, 10, 0)).toBe(4);
  });

  it("ignores other keys and empty lists", () => {
    expect(target("Enter", 3)).toBeNull();
    expect(target("a", 3)).toBeNull();
    expect(target("ArrowDown", 0, 0)).toBeNull();
  });
});
