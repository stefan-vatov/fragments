import { describe, expect, it } from "vitest";
import { normaliseTags, tagCommitNote, tagDraftFor, tagHint } from "../src/tags";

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

  it("removes the zero-width joiner Obsidian cannot read and names the change", () => {
    const joined = `dev${String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb)}`;
    const split = `dev${String.fromCodePoint(0x1f469, 0x1f4bb)}`;
    expect(normaliseTags(joined)).toEqual({ tags: [split], adjusted: [split], dropped: [] });
  });

  it("keeps flags, skin tones and variation selectors", () => {
    const flag = String.fromCodePoint(0x1f1e7, 0x1f1ec);
    const thumb = String.fromCodePoint(0x1f44d, 0x1f3fd);
    const heart = `a${String.fromCodePoint(0x2764, 0xfe0f)}b`;
    expect(normaliseTags(`${flag}, bg${flag}, ${thumb}, ${heart}`)).toEqual({
      tags: [flag, `bg${flag}`, thumb, heart],
      adjusted: [],
      dropped: [],
    });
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

describe("tagDraftFor", () => {
  it("is empty for a note without tags", () => {
    expect(tagDraftFor([])).toBe("");
  });

  it("ends the existing tags with a separator, so typing starts a new tag", () => {
    expect(tagDraftFor(["bulk", "even"])).toBe("bulk, even, ");
    expect(normaliseTags(`${tagDraftFor(["bulk", "even"])}newtag`).tags).toEqual([
      "bulk",
      "even",
      "newtag",
    ]);
  });

  it("keeps the note's tags when committed untouched or with a pasted list", () => {
    expect(normaliseTags(tagDraftFor(["bulk", "even"])).tags).toEqual(["bulk", "even"]);
    expect(normaliseTags(`${tagDraftFor(["bulk"])}a, b`).tags).toEqual(["bulk", "a", "b"]);
  });
});

describe("tagCommitNote", () => {
  const note = (previous: string[], draft: string) => tagCommitNote(previous, normaliseTags(draft));

  it("names an existing tag that a commit extended or shortened", () => {
    // Deleting the separator and typing on merges the new text into "gamma".
    expect(note(["bulk", "gamma"], "bulk, gammazeta")).toBe("Replaced #gamma with #gammazeta");
    expect(note(["bulk", "gammazeta"], "bulk, gamma")).toBe("Replaced #gammazeta with #gamma");
  });

  it("names an existing tag that a commit dropped", () => {
    expect(note(["bulk", "even", "alpha"], "bulk, alpha")).toBe("Removed #even");
    expect(note(["a", "b"], "")).toBe("Removed #a · removed #b");
    expect(note(["bulk", "gamma"], "bulk, delta")).toBe("Removed #gamma");
  });

  it("joins the changes with what the normaliser changed or left out", () => {
    expect(note(["gamma"], "gammazeta, two words")).toBe(
      "Replaced #gamma with #gammazeta · saved as #two-words",
    );
    expect(note(["gamma"], "2024")).toBe("Removed #gamma · left out 2024");
  });

  it("says nothing new when every existing tag is kept", () => {
    expect(note(["bulk", "even"], "bulk, even, ")).toBeNull();
    expect(note(["bulk"], "bulk, newtag")).toBeNull();
    // Tags are compared in their written form: case and "#" do not count.
    expect(note(["Work"], "#work")).toBeNull();
    // A note's unreadable tag is reported once, as left out, not also as removed.
    expect(note(["2024"], "2024")).toBe("Not tags, left out: 2024");
    expect(note(["bulk"], "bulk, two words")).toBe("Saved as #two-words");
  });
});

describe("unreadable values in a note's tag list", () => {
  const note = (previous: string[], draft: string, unreadable: string[]) =>
    tagCommitNote(previous, normaliseTags(draft), unreadable);

  it("names each as removed when the commit writes the tags", () => {
    expect(note(["keep"], "keep, fresh", ["2024"])).toBe("Removed #2024");
    expect(note(["keep", "gamma"], "keep", ["2024", "true"])).toBe(
      "Removed #gamma · removed #2024 · removed #true",
    );
    expect(note(["keep"], "keep, two words", ["2024"])).toBe("Removed #2024 · saved as #two-words");
  });

  it("says nothing of them when the commit writes nothing", () => {
    expect(note(["keep"], "keep, ", ["2024"])).toBeNull();
  });

  it("reports one typed again once, as left out", () => {
    expect(note(["keep"], "keep, fresh, 2024", ["2024"])).toBe("Not tags, left out: 2024");
  });
});
