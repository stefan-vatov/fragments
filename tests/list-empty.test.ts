import { describe, expect, it } from "vitest";
import { listEmptyState, noSnippetsMatch, noTitlesOrTagsMatch } from "../src/list-empty";

describe("listEmptyState", () => {
  it("echoes the query and offers a wider search outside All", () => {
    expect(listEmptyState({ kind: "collection", value: "Python" }, " zzz ", "")).toEqual({
      kind: "no-match",
      message: "No snippets match “zzz”",
      searchAll: true,
    });
    expect(listEmptyState({ kind: "all" }, "zzz", "bulk")).toEqual({
      kind: "no-match",
      message: "No snippets match “zzz”",
      searchAll: false,
    });
  });

  it("cuts a long query at 32 characters", () => {
    const state = listEmptyState({ kind: "all" }, "x".repeat(40), "");
    expect(state.message).toBe(`No snippets match “${"x".repeat(31)}…”`);
    // Characters, not UTF-16 units: an emoji is not split.
    const emoji = listEmptyState({ kind: "all" }, "🚀".repeat(32), "");
    expect(emoji.message).toBe(`No snippets match “${"🚀".repeat(32)}”`);
  });

  it("names a tag filter that matched nothing", () => {
    expect(listEmptyState({ kind: "starred" }, "", "bulk")).toEqual({
      kind: "no-match",
      message: "No snippets tagged #bulk here",
      searchAll: true,
    });
  });

  it("describes an empty scope by its cause", () => {
    expect(listEmptyState({ kind: "collection", value: "Python" }, "", "")).toEqual({
      kind: "empty-collection",
      message: "No snippets in Python yet.",
    });
    expect(listEmptyState({ kind: "starred" }, "", "").message).toBe(
      "Nothing starred yet. Star a snippet to pin it here.",
    );
    expect(listEmptyState({ kind: "recent" }, "", "").message).toBe(
      "Nothing edited in the last 30 days.",
    );
    expect(listEmptyState({ kind: "tag", value: "go" }, "", "").message).toBe(
      "No snippets tagged #go.",
    );
    expect(listEmptyState({ kind: "all" }, "   ", "")).toEqual({
      kind: "empty-library",
      message: "No snippets yet.",
    });
  });
});

describe("noSnippetsMatch", () => {
  it("names the trimmed query and cuts a long one", () => {
    expect(noSnippetsMatch("  docker ")).toBe("No snippets match “docker”");
    expect(noSnippetsMatch("y".repeat(40))).toBe(`No snippets match “${"y".repeat(31)}…”`);
  });
});

describe("noTitlesOrTagsMatch", () => {
  it("names the query and points to the list for body text", () => {
    expect(noTitlesOrTagsMatch(" qa-global ")).toBe(
      "No titles or tags match “qa-global”. Search body text from the list.",
    );
  });
});
