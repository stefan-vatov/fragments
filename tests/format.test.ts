import { describe, expect, it } from "vitest";
import { countCharacters, countWords, formatAge, plural, renameNote } from "../src/format";

// Local wall-clock times, so calendar days hold in any time zone.
const at = (day: number, hour = 12, minute = 0): number =>
  new Date(2026, 2, day, hour, minute).getTime();
const NOW = at(15);

describe("formatAge", () => {
  it("says just now for under a minute and for times ahead of the clock", () => {
    expect(formatAge(NOW, NOW)).toBe("just now");
    expect(formatAge(NOW - 59_000, NOW)).toBe("just now");
    expect(formatAge(NOW + 5 * 60_000, NOW)).toBe("just now");
  });

  it("counts minutes, then hours", () => {
    expect(formatAge(NOW - 60_000, NOW)).toBe("1m ago");
    expect(formatAge(NOW - 59 * 60_000, NOW)).toBe("59m ago");
    expect(formatAge(NOW - 60 * 60_000, NOW)).toBe("1h ago");
    expect(formatAge(at(14, 13), NOW)).toBe("23h ago");
  });

  it("names yesterday, then counts days by the calendar up to six", () => {
    expect(formatAge(at(14, 11), NOW)).toBe("yesterday");
    expect(formatAge(at(14, 0, 5), at(15, 23))).toBe("yesterday");
    expect(formatAge(at(13, 23), at(15, 1))).toBe("2d ago");
    expect(formatAge(at(9), NOW)).toBe("6d ago");
  });

  it("shows a date after a week, with the year once it is almost a year old", () => {
    expect(formatAge(at(8), NOW, "en-US")).toBe("Mar 8");
    expect(formatAge(new Date(2025, 5, 1).getTime(), NOW, "en-US")).toBe("Jun 1");
    expect(formatAge(new Date(2024, 2, 1).getTime(), NOW, "en-US")).toBe("Mar 1, 2024");
    expect(formatAge(new Date(2025, 3, 1).getTime(), NOW, "en-GB")).toBe("1 Apr 2025");
  });
});

describe("plural", () => {
  it("uses the singular for exactly one and groups digits", () => {
    expect(plural(0, "snippet", "snippets")).toBe("0 snippets");
    expect(plural(1, "snippet", "snippets")).toBe("1 snippet");
    expect(plural(2, "tag", "tags")).toBe("2 tags");
    expect(plural(3520, "word", "words", "en-US")).toBe("3,520 words");
  });
});

describe("countCharacters", () => {
  it("counts what a person sees as one character once", () => {
    expect(countCharacters("")).toBe(0);
    expect(countCharacters("abc")).toBe(3);
    expect(countCharacters("👍🏽")).toBe(1);
    expect(countCharacters("👨‍👩‍👧 ok")).toBe(4);
    expect(countCharacters("é")).toBe(1);
    expect(countCharacters("a\r\nb")).toBe(3);
  });
});

describe("countWords", () => {
  it("counts runs of non-whitespace across lines and repeated spaces", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords("one  two\nthree\t four")).toBe(4);
    expect(countWords("日本語 テキスト")).toBe(2);
  });
});

describe("renameNote", () => {
  it("names the title a taken name was given", () => {
    expect(renameNote("Bulk note 21", "Bulk note 21 (1)")).toBe(
      "“Bulk note 21” is taken, so this note is titled “Bulk note 21 (1)”.",
    );
    expect(renameNote("  Notes  ", "Notes (2)")).toBe(
      "“Notes” is taken, so this note is titled “Notes (2)”.",
    );
  });

  it("stays quiet when the note got the title as typed", () => {
    expect(renameNote("Notes", "Notes")).toBeNull();
    expect(renameNote(" Notes ", "Notes")).toBeNull();
    // A pasted file name loses its extension; that is not a different title.
    expect(renameNote("Notes.md", "Notes")).toBeNull();
  });
});
