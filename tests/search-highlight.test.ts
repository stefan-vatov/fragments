import { describe, expect, it } from "vitest";
import type { Fragment } from "../src/library";
import {
  matchingTag,
  matchRanges,
  paletteMatches,
  paletteStart,
  PREVIEW_LENGTH,
  previewWindow,
  rowPreview,
} from "../src/search";

const fragment = (patch: Partial<Fragment> & { path: string }): Fragment => ({
  title: patch.path,
  collection: "",
  tags: [],
  starred: false,
  language: "plaintext",
  modified: 1_000,
  preview: "",
  searchText: "",
  ...patch,
});

describe("matchRanges", () => {
  it("finds every occurrence of each term, ignoring case", () => {
    expect(matchRanges("Git push, then git pull", "git")).toEqual([
      [0, 3],
      [15, 18],
    ]);
  });

  it("merges overlapping and touching terms", () => {
    expect(matchRanges("database", "data base")).toEqual([[0, 8]]);
    expect(matchRanges("abcd", "abc bcd")).toEqual([[0, 4]]);
  });

  it("drops a leading # from a term", () => {
    expect(matchRanges("#shell", "#shell")).toEqual([[1, 6]]);
  });

  it("marks nothing for scattered letters or an empty query", () => {
    expect(matchRanges("Alpha Beta", "alphabeta")).toEqual([]);
    expect(matchRanges("Alpha", "  ")).toEqual([]);
  });

  it("marks nothing when lower-casing changes the text's length", () => {
    expect(matchRanges("İstanbul git", "git")).toEqual([]);
  });
});

describe("previewWindow", () => {
  const filler = (count: number): string => Array.from({ length: count }, () => "word").join(" ");

  it("keeps the start when there is no query or the match is already shown", () => {
    const text = `${filler(50)} needle42`;
    expect(previewWindow(text, "")).toBe(text.slice(0, PREVIEW_LENGTH));
    expect(previewWindow(`needle42 ${filler(50)}`, "needle42")).toBe(
      `needle42 ${filler(50)}`.slice(0, PREVIEW_LENGTH),
    );
  });

  it("opens up to 12 characters before a later match, at a word start", () => {
    const text = `${filler(40)} the needle42 is here`;
    const shown = previewWindow(text, "needle42");
    expect(shown.startsWith("…")).toBe(true);
    expect(shown).toContain("needle42");
    const lead = shown.indexOf("needle42") - 1;
    expect(lead).toBeGreaterThan(0);
    expect(lead).toBeLessThanOrEqual(12);
    expect(shown[1]).not.toBe(" ");
    expect(text.includes(` ${shown.slice(1, 6)}`)).toBe(true);
  });

  it("moves for a match that the shown length would cut", () => {
    const text = `${"x".repeat(PREVIEW_LENGTH - 4)} needle42`;
    expect(previewWindow(text, "needle42").endsWith("needle42")).toBe(true);
  });

  it("does not open on half of a surrogate pair", () => {
    const text = `${"😀".repeat(100)}needle42`;
    const shown = previewWindow(text, "needle42");
    expect(shown.codePointAt(1)).toBe(0x1f600);
  });

  it("keeps the start when the text has no match", () => {
    expect(previewWindow("plain text", "absent")).toBe("plain text");
  });
});

describe("rowPreview", () => {
  const body = `${Array.from({ length: 40 }, () => "word").join(" ")} needle42 here`;

  it("moves to a term that only the body contains", () => {
    expect(rowPreview({ title: "Note 1", tags: [], preview: body }, "needle42")).toMatch(
      /^….*needle42/,
    );
  });

  it("keeps the start when the title or a tag already shows every term", () => {
    expect(rowPreview({ title: "needle42 notes", tags: [], preview: body }, "needle42")).toBe(
      body.slice(0, PREVIEW_LENGTH),
    );
    expect(rowPreview({ title: "Note", tags: ["needle42"], preview: body }, "#needle42")).toBe(
      body.slice(0, PREVIEW_LENGTH),
    );
  });
});

describe("matchingTag", () => {
  it("prefers the first tag that contains a term", () => {
    expect(matchingTag(["shell", "git", "github"], "git")).toBe("git");
    expect(matchingTag(["Shell", "GitOps"], "#git")).toBe("GitOps");
  });

  it("falls back to the first tag, or none", () => {
    expect(matchingTag(["shell", "bash"], "zzz")).toBe("shell");
    expect(matchingTag([], "git")).toBeUndefined();
  });
});

describe("paletteMatches", () => {
  const git = fragment({ path: "a", title: "Undo last commit", tags: ["git"], modified: 3 });
  const prune = fragment({ path: "b", title: "Prune merged branches", tags: ["git"], modified: 2 });
  const noise = fragment({ path: "c", title: "Long SQL migration", tags: ["sql"], modified: 9 });

  it("leaves out scattered-letter matches when a fragment contains the term", () => {
    expect(paletteMatches([noise, git, prune], "git").map((item) => item.path)).toEqual(["a", "b"]);
  });

  it("keeps scattered-letter matches when nothing contains the term", () => {
    const alpha = fragment({ path: "d", title: "Alpha Beta" });
    expect(paletteMatches([alpha, noise], "alphabeta").map((item) => item.path)).toEqual(["d"]);
  });

  it("needs every term written out for a fragment to count as containing them", () => {
    const scattered = fragment({ path: "s", title: "Squash all", tags: ["git"], modified: 9 });
    const both = fragment({ path: "e", title: "git sql notes", modified: 1 });
    expect(paletteMatches([scattered], "git sql").map((item) => item.path)).toEqual(["s"]);
    expect(paletteMatches([scattered, both], "git sql").map((item) => item.path)).toEqual(["e"]);
  });

  it("ranks by score, then most recent, up to the limit", () => {
    const older = fragment({ path: "f", title: "git", modified: 1 });
    const newer = fragment({ path: "g", title: "git", modified: 5 });
    expect(paletteMatches([older, newer, git], "git", 2).map((item) => item.path)).toEqual([
      "g",
      "f",
    ]);
  });
});

describe("paletteStart", () => {
  const long = fragment({
    path: "l",
    title:
      "A very long fragment title that keeps going to see how the list and the editor header handle wrapping and truncation in narrow panes",
    tags: ["edge-case", "a-really-long-tag-name-for-testing-overflow"],
  });
  const command = "New snippet";
  const start = (titles: Fragment[], query: string): number =>
    paletteStart(paletteMatches(titles, query), query, command);

  it("picks the command typed in full over scattered-letter title matches", () => {
    expect(paletteMatches([long], "New snippet")).toHaveLength(1);
    expect(start([long], "New snippet")).toBe(1);
    expect(start([long], "new  SNIPPET ")).toBe(1);
  });

  it("picks a command the query starts when no title contains the terms", () => {
    expect(start([long], "new snip")).toBe(1);
    expect(start([long], "new")).toBe(1);
  });

  it("keeps a title that contains the typed terms first for a partial label", () => {
    const letter = fragment({ path: "n", title: "Newsletter template" });
    expect(start([long, letter], "new")).toBe(0);
    expect(start([long, letter], "n")).toBe(0);
  });

  it("prefers the full label to titles that only contain it", () => {
    const ideas = fragment({ path: "i", title: "New snippet ideas" });
    expect(start([ideas], "New snippet")).toBe(1);
  });

  it("keeps a title equal to the full label", () => {
    const ideas = fragment({ path: "i", title: "New snippet ideas", modified: 9 });
    const same = fragment({ path: "s", title: "New Snippet", modified: 1 });
    const items = [ideas, same];
    expect(paletteStart(items, "new snippet", command)).toBe(1);
  });

  it("picks a command that names the query over scattered-letter matches", () => {
    const docker = fragment({ path: "d", title: "Docker compose" });
    const items = (query: string) => paletteMatches([long, docker], query);
    expect(items("fv idea")).toContain(long);
    expect(paletteStart(items("fv idea"), "fv idea", command, true)).toBe(items("fv idea").length);
    // A snippet that contains every term stays first.
    expect(paletteStart(items("docker"), "docker", command, true)).toBe(0);
  });

  it("starts at the first snippet when the query is not the start of the label", () => {
    expect(start([long], "")).toBe(0);
    expect(start([long], "snippet")).toBe(0);
    expect(start([fragment({ path: "d", title: "Docker" })], "docker")).toBe(0);
    expect(start([], "zzqx")).toBe(0);
  });
});
