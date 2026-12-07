import { describe, expect, it } from "vitest";
import { normaliseTags, tagHint } from "../src/tags";

describe("normaliseTags", () => {
  it("stores the editor's example in a form Obsidian reads", () => {
    expect(normaliseTags("React, react, #Hooks, two words, c++")).toEqual({
      tags: ["react", "hooks", "two-words", "c"],
      adjusted: ["two-words", "c"],
      dropped: [],
    });
  });

  it("keeps what Obsidian accepts unchanged", () => {
    const accepted = "née, 日本, under_score, -lead, 1a, ١٢٣, rocket🚀, a/b, dash-ed";
    expect(normaliseTags(accepted)).toEqual({
      tags: ["née", "日本", "under_score", "-lead", "1a", "١٢٣", "rocket🚀", "a/b", "dash-ed"],
      adjusted: [],
      dropped: [],
    });
  });

  it("keeps emoji joined by a zero-width joiner", () => {
    const coder = `dev${String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb)}`;
    expect(normaliseTags(coder).tags).toEqual([coder]);
  });

  it("removes characters a tag cannot hold and tidies slashes", () => {
    expect(normaliseTags("a.b, a&b, c#, a+b, trail/, /lead, x//y, two   words").tags).toEqual([
      "ab",
      "c",
      "trail",
      "lead",
      "x/y",
      "two-words",
    ]);
  });

  it("leaves out values that cannot be tags", () => {
    expect(normaliseTags("2024, ok, 2024").dropped).toEqual(["2024"]);
    expect(normaliseTags("2024, +++, ok, , #")).toEqual({
      tags: ["ok"],
      adjusted: [],
      dropped: ["2024", "+++"],
    });
  });

  it("does not report plain case or hash changes as adjustments", () => {
    expect(normaliseTags(" #Work ,JS").adjusted).toEqual([]);
    expect(normaliseTags(" #Work ,JS").tags).toEqual(["work", "js"]);
  });
});

describe("tagHint", () => {
  it("names what was changed or left out", () => {
    expect(tagHint(normaliseTags("two words, ok"))).toBe("Saved as #two-words");
    expect(tagHint(normaliseTags("two words, 2024"))).toBe("Saved as #two-words · left out 2024");
    expect(tagHint(normaliseTags("2024"))).toBe("Not tags, left out: 2024");
    expect(tagHint(normaliseTags("Work, #js"))).toBeNull();
  });
});
