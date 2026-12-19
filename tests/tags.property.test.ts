// @vitest-environment node
// Hegel property tests for the tag normaliser. They run in the node environment:
// under jsdom, Vitest would resolve Hegel's browser (Wasm) build.
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { expect, test } from "vitest";
import { normaliseTags, tagDraftFor } from "../src/tags";

// Whatever someone might type or paste into the tag field: any Unicode, with
// commas and the characters the normaliser rewrites drawn often.
const drafts = gs.oneOf(
  gs.text({ maxSize: 60 }),
  gs.text({ alphabet: "aZ9_-/#, .+&é🙂‍\u{1f1ec}\u{1f1e7}", maxSize: 40 }),
);

test("stored tags are already normal: editing them again changes nothing", () =>
  hegel.test((tc) => {
    const { tags } = normaliseTags(tc.draw(drafts));
    expect(normaliseTags(tagDraftFor(tags))).toEqual({ tags, adjusted: [], dropped: [] });
  }));

test("every stored tag is one Obsidian can read", () =>
  hegel.test((tc) => {
    const { tags } = normaliseTags(tc.draw(drafts));
    expect(new Set(tags).size).toBe(tags.length);
    for (const tag of tags) {
      expect(tag).not.toBe("");
      expect(tag).not.toMatch(/[\s,#]/u);
      expect(tag).not.toMatch(/^[0-9]+$/);
      expect(tag).not.toMatch(/^\/|\/$|\/\//);
      expect(tag).toBe(tag.toLowerCase());
    }
  }));
