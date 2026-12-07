import { Option } from "effect";
import { describe, expect, it } from "vitest";
import type { Fragment } from "../src/library";
import { paletteNewTitle } from "../src/search";

const fragment = (title: string): Fragment =>
  ({ path: `Fragments/${title}.md`, title, tags: [], collection: "" }) as unknown as Fragment;

const entries = [fragment("Deploy script"), fragment("Notes")];

describe("paletteNewTitle", () => {
  it("offers the trimmed query when no title matches it", () => {
    expect(paletteNewTitle(entries, "  Brand new idea ", "New snippet")).toEqual(
      Option.some("Brand new idea"),
    );
    // A pasted file name loses its extension, as a rename would.
    expect(paletteNewTitle(entries, "draft.md", "New snippet")).toEqual(Option.some("draft"));
  });

  it("offers nothing for an existing title in any case", () => {
    expect(paletteNewTitle(entries, "deploy SCRIPT", "New snippet")).toEqual(Option.none());
    expect(paletteNewTitle(entries, "Notes.md", "New snippet")).toEqual(Option.none());
  });

  it("offers nothing for an empty query or the start of the command", () => {
    expect(paletteNewTitle(entries, "   ", "New snippet")).toEqual(Option.none());
    expect(paletteNewTitle(entries, ".md", "New snippet")).toEqual(Option.none());
    expect(paletteNewTitle(entries, "new", "New snippet")).toEqual(Option.none());
    expect(paletteNewTitle(entries, "New  Snippet", "New snippet")).toEqual(Option.none());
    // Past the label, the query names a snippet.
    expect(paletteNewTitle(entries, "new snippet ideas", "New snippet")).toEqual(
      Option.some("new snippet ideas"),
    );
  });
});
