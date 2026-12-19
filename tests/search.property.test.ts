// @vitest-environment node
// Hegel property tests for search ranking and highlighting. Node environment:
// see tags.property.test.ts.
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { expect, test } from "vitest";
import type { Fragment } from "../src/library";
import {
  compareNames,
  foldCase,
  indexFragments,
  matchRanges,
  matchScore,
  previewWindow,
  searchFragments,
} from "../src/search";

// Greek words in either case, so a capital sigma lands at the end of a word
// (where JavaScript lower-cases it to "ς") as well as inside one ("σ").
const greek = gs.text({ alphabet: "ΑαΒβΣσς ·'", maxSize: 24 });

const texts = gs.oneOf(gs.text({ maxSize: 80 }), greek);

/** A query term cut from `text`: a non-blank slice without whitespace or a leading "#". */
const termFrom = (tc: hegel.TestCase, text: string): string => {
  const start = tc.draw(gs.integers({ minValue: 0, maxValue: text.length }));
  const end = tc.draw(gs.integers({ minValue: start, maxValue: text.length }));
  const term = text.slice(start, end);
  tc.assume(term !== "" && !/\s/u.test(term) && !term.startsWith("#"));
  return term;
};

test("a query cut from a text always matches it", () =>
  hegel.test((tc) => {
    const text = tc.draw(texts);
    expect(matchScore(text, termFrom(tc, text))).toBeGreaterThan(0);
  }));

test("a Greek query matches its text in either case", () =>
  hegel.test((tc) => {
    const text = tc.draw(greek);
    const term = termFrom(tc, text);
    for (const query of [term.toUpperCase(), term.toLowerCase()]) {
      expect(matchScore(text, query)).toBeGreaterThan(0);
      expect(matchRanges(text, query)).not.toEqual([]);
    }
  }));

test("highlight ranges are sorted, separate, and inside the text", () =>
  hegel.test((tc) => {
    const text = tc.draw(texts);
    const query = tc.draw(gs.oneOf(texts, gs.just(termFrom(tc, text))));
    const ranges = matchRanges(text, query);
    ranges.forEach(([start, end], index) => {
      expect(0 <= start && start < end && end <= text.length).toBe(true);
      if (index > 0) expect(start).toBeGreaterThan(ranges[index - 1][1]);
    });
  }));

test("a highlighted term covers its occurrence", () =>
  hegel.test((tc) => {
    const text = tc.draw(texts);
    const term = termFrom(tc, text);
    tc.assume(foldCase(text).length === text.length);
    const at = foldCase(text).indexOf(foldCase(term));
    tc.assume(at >= 0);
    const covered = matchRanges(text, term).some(
      ([start, end]) => start <= at && at + term.length <= end,
    );
    expect(covered).toBe(true);
  }));

test("a row preview is a window of the text", () =>
  hegel.test((tc) => {
    const text = tc.draw(gs.text({ maxSize: 300 }));
    const query = tc.draw(gs.oneOf(texts, gs.just(termFrom(tc, text))));
    const length = tc.draw(gs.integers({ minValue: 1, maxValue: 160 }));
    const preview = previewWindow(text, query, length);
    const shown = preview.startsWith("…") ? preview.slice(1) : preview;
    expect(text.includes(shown)).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(length);
  }));

test("name order is a strict total order", () =>
  hegel.test((tc) => {
    const names = gs.text({ alphabet: "aAbB1 2é", maxSize: 6 });
    const [a, b, c] = [tc.draw(names), tc.draw(names), tc.draw(names)];
    expect(Math.sign(compareNames(a, b)) + Math.sign(compareNames(b, a))).toBe(0);
    expect(compareNames(a, b) === 0).toBe(a === b);
    if (compareNames(a, b) < 0 && compareNames(b, c) < 0)
      expect(compareNames(a, c)).toBeLessThan(0);
  }));

// Few distinct titles, tags and times, so scores and sort keys tie often.
const fragments = gs
  .record({
    title: gs.text({ alphabet: "ab 1", maxSize: 4 }),
    tags: gs.arrays(gs.sampledFrom(["a", "ab", "b"]), { maxSize: 2 }),
    modified: gs.integers({ minValue: 0, maxValue: 3 }),
    starred: gs.booleans(),
  })
  .map(({ title, tags, modified, starred }): Fragment => ({
    path: `Snippets/${title}.md`,
    title,
    collection: "",
    tags,
    starred,
    language: "",
    modified,
    preview: "",
    searchText: title,
  }));

test("a limited search returns the head of the full ranking", () =>
  hegel.test((tc) => {
    const index = indexFragments(tc.draw(gs.arrays(fragments, { maxSize: 12 })));
    const options = {
      query: tc.draw(gs.text({ alphabet: "ab #", maxSize: 3 })),
      sort: tc.draw(gs.sampledFrom(["recent", "name"] as const)),
      now: 0,
    };
    const limit = tc.draw(gs.integers({ minValue: 0, maxValue: 14 }));
    expect(searchFragments(index, { ...options, limit })).toEqual(
      searchFragments(index, options).slice(0, limit),
    );
  }));
