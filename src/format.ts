const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Past this, a date reads better with its year ("Mar 1, 2024").
const WITH_YEAR_AFTER_DAYS = 330;

const startOfDay = (time: number): number => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

// Calendar days between two times in local time; DST days are 23 or 25 hours.
const calendarDays = (from: number, to: number): number =>
  Math.round((startOfDay(to) - startOfDay(from)) / (24 * HOUR));

/**
 * How long ago `modified` was, as of `now`: "just now", "5m ago", "3h ago",
 * "yesterday", "4d ago", then a date ("Mar 1"), with its year once it is
 * almost a year old ("Mar 1, 2024"). A time in the future reads "just now".
 */
export function formatAge(modified: number, now: number, locale?: string): string {
  const elapsed = now - modified;
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m ago`;
  if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)}h ago`;
  const days = calendarDays(modified, now);
  if (days <= 1) return "yesterday";
  if (days <= 6) return `${days}d ago`;
  const options: Intl.DateTimeFormatOptions =
    days > WITH_YEAR_AFTER_DAYS
      ? { year: "numeric", month: "short", day: "numeric" }
      : { month: "short", day: "numeric" };
  return new Intl.DateTimeFormat(locale, options).format(modified);
}

/** A count with its noun: "1 snippet", "2 snippets", "3,520 words". */
export function plural(count: number, one: string, many: string, locale?: string): string {
  return `${count.toLocaleString(locale)} ${count === 1 ? one : many}`;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Characters as a person counts them: an emoji or an accented letter is one. */
export function countCharacters(text: string): number {
  let count = 0;
  for (const _ of graphemes.segment(text)) count += 1;
  return count;
}

const WHITESPACE = /\s/;

/** Runs of non-whitespace characters. */
export function countWords(text: string): number {
  let words = 0;
  let inWord = false;
  for (const character of text) {
    if (WHITESPACE.test(character)) {
      inWord = false;
      continue;
    }
    if (!inWord) {
      inWord = true;
      words += 1;
    }
  }
  return words;
}

/**
 * The note after a rename whose typed title was taken, so the note got a
 * numbered one ("Notes (1)"); null when it got the title as typed. The typed
 * title is read the way a rename reads it: trimmed, without a ".md" ending.
 */
export function renameNote(typed: string, final: string): string | null {
  const requested = typed.trim().replace(/\.md$/i, "").trim();
  return requested === final ? null : `“${requested}” is taken, so this note is titled “${final}”.`;
}
