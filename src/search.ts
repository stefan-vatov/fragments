import { Option } from "effect";
import type { Fragment } from "./library";

export type SearchScope = {
  kind: "all" | "starred" | "recent" | "collection" | "tag";
  value?: string;
};

interface SearchEntry {
  fragment: Fragment;
  title: string;
  collection: string;
  tags: string[];
}

interface RankedFragment {
  fragment: Fragment;
  score: number;
}

interface SearchOptions {
  query: string;
  scope?: SearchScope;
  tagFilter?: string;
  sort?: "recent" | "name";
  limit?: number;
  includeBody?: boolean;
  now?: number;
}

/**
 * Text as search compares it, ignoring case: lower-cased, with the final
 * sigma "ς" folded to "σ". JavaScript lower-cases "Σ" to "ς" at the end of a
 * word but to "σ" elsewhere, so a query "Σ" would otherwise miss "ΑΣ". The
 * result has the same length as `text` whenever its lower-case form does, so
 * highlight offsets stay aligned.
 */
export const foldCase = (text: string): string => text.toLowerCase().replaceAll("ς", "σ");

export function indexFragments(fragments: Fragment[]): SearchEntry[] {
  return fragments.map((fragment) => ({
    fragment,
    title: foldCase(fragment.title),
    collection: foldCase(fragment.collection),
    tags: fragment.tags.map(foldCase),
  }));
}

function matchesScope(item: Fragment, scope: SearchScope | undefined, now: number): boolean {
  switch (scope?.kind) {
    case "starred":
      return item.starred;
    case "recent":
      return now - item.modified <= 30 * 86400000;
    case "collection":
      return item.collection === scope.value || item.collection.startsWith(`${scope.value}/`);
    case "tag":
      return item.tags.includes(scope.value ?? "");
    case "all":
    case undefined:
      return true;
  }
  return true;
}

/** The fragments a sidebar scope shows, before any query or tag filter. */
export const inScope = (
  fragments: readonly Fragment[],
  scope: SearchScope | undefined,
  now: number,
): Fragment[] => fragments.filter((item) => matchesScope(item, scope, now));

/** Every tag with its use count: most used first, ties in name order. */
export function countTags(fragments: readonly Fragment[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of fragments)
    for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || compareNames(a[0], b[0]));
}

/** A query's terms: case-folded, split on whitespace, a leading "#" dropped. */
const searchTerms = (query: string): string[] =>
  foldCase(query)
    .split(/\s+/)
    .map((term) => term.replace(/^#/, ""))
    .filter(Boolean);

function fieldScore(text: string, term: string): number {
  if (text === term) return 120;
  if (text.startsWith(term)) return 100 - Math.min(text.length - term.length, 20) / 4;
  const contiguous = text.indexOf(term);
  if (contiguous >= 0)
    return (contiguous === 0 || /[\s_./-]/.test(text[contiguous - 1]) ? 84 : 72) - contiguous / 10;

  let position = 0;
  let first = -1;
  let gaps = 0;
  for (const character of term) {
    const found = text.indexOf(character, position);
    if (found < 0) return -1;
    if (first < 0) first = found;
    else gaps += found - position;
    position = found + 1;
  }
  return Math.max(1, 58 - first - gaps * 2 - (text.length - term.length) / 8);
}

// One text field's fuzzy score, exposed so the palette ranks results the same
// way the fragment list does instead of requiring a contiguous substring.
export function matchScore(text: string, query: string): number {
  const terms = searchTerms(query);
  if (terms.length === 0) return 0;
  const haystack = foldCase(text);
  let total = 0;
  for (const term of terms) {
    const score = fieldScore(haystack, term);
    if (score < 0) return -1;
    total += score;
  }
  return total;
}

function entryScore(entry: SearchEntry, terms: string[], includeBody: boolean): number {
  let total = 0;
  for (const term of terms) {
    const title = fieldScore(entry.title, term);
    let tag = -1;
    for (const value of entry.tags) tag = Math.max(tag, fieldScore(value, term));
    let best = Math.max(title >= 0 ? title + 8 : -1, tag);
    if (includeBody && best < 0) {
      if (entry.collection.includes(term)) best = 30;
      else if (entry.fragment.searchText.includes(term)) best = 15;
    }
    if (best < 0) return -1;
    total += best;
  }
  return total;
}

// Names sort the way people count: "Note 2" before "Note 10", case aside.
const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Natural, case-insensitive order for titles and collection names. */
export const compareNames = (left: string, right: string): number =>
  nameCollator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0);

function compare(left: RankedFragment, right: RankedFragment, sort: "recent" | "name"): number {
  if (left.score !== right.score) return right.score - left.score;
  return sort === "name"
    ? compareNames(left.fragment.title, right.fragment.title)
    : right.fragment.modified - left.fragment.modified;
}

export function searchFragments(index: SearchEntry[], options: SearchOptions): Fragment[] {
  const {
    query,
    scope,
    tagFilter,
    sort = "recent",
    limit,
    includeBody = false,
    now = Date.now(),
  } = options;
  const terms = searchTerms(query);
  const results: RankedFragment[] = [];
  for (const entry of index) {
    if (!matchesScope(entry.fragment, scope, now)) continue;
    if (tagFilter && !entry.fragment.tags.includes(tagFilter)) continue;
    const score = entryScore(entry, terms, includeBody);
    if (score < 0) continue;
    const result = { fragment: entry.fragment, score };
    if (limit === undefined) {
      results.push(result);
      continue;
    }
    let position = 0;
    while (position < results.length && compare(results[position], result, sort) <= 0) position++;
    if (position < limit) results.splice(position, 0, result);
    if (results.length > limit) results.pop();
  }
  if (limit === undefined) results.sort((a, b) => compare(a, b, sort));
  return results.map((result) => result.fragment);
}

/** The characters of a row preview shown before the row's own ellipsis. */
export const PREVIEW_LENGTH = 140;
// How much text a preview keeps before a match it was moved to show: short
// enough that the match stays in view in the narrowest list pane (about 28
// characters wide).
const PREVIEW_LEAD = 12;

/**
 * Where the query's terms occur in `text`, ignoring case: sorted, merged
 * [start, end) ranges. Only whole-term occurrences count, not the scattered
 * letters of a fuzzy match. Text whose lower-case form has a different length
 * gets none, since its offsets would not line up.
 */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const lower = foldCase(text);
  if (lower.length !== text.length) return [];
  const found: Array<[number, number]> = [];
  for (const term of searchTerms(query))
    for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length))
      found.push([at, at + term.length]);
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of found) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/**
 * The part of a fragment's plain text its row shows. It is the start of the
 * text unless the first match of `query` would end past the shown length;
 * then the window opens about PREVIEW_LEAD characters before that match, at a
 * word start when there is one, behind an ellipsis.
 */
export function previewWindow(text: string, query: string, length = PREVIEW_LENGTH): string {
  const first = matchRanges(text, query)[0];
  if (!first || first[1] <= length) return text.slice(0, length);
  let start = Math.max(0, first[0] - PREVIEW_LEAD);
  const space = text.indexOf(" ", start);
  if (space >= 0 && space < first[0]) start = space + 1;
  // Never open on the second half of a surrogate pair.
  if (/[\uDC00-\uDFFF]/.test(text[start] ?? "")) start += 1;
  return `…${text.slice(start, start + length)}`;
}

/**
 * A list row's preview for `query`: windowed on the terms the row's title and
 * tags do not already show, so a body-only match says why the row is listed.
 */
export function rowPreview(
  fragment: Pick<Fragment, "title" | "tags" | "preview">,
  query: string,
): string {
  const shown = foldCase(`${fragment.title} ${fragment.tags.join(" ")}`);
  const hidden = searchTerms(query).filter((term) => !shown.includes(term));
  return previewWindow(fragment.preview, hidden.join(" "));
}

/** The tag a palette row shows: the first containing a query term, else the first. */
export function matchingTag(tags: readonly string[], query: string): string | undefined {
  const terms = searchTerms(query);
  return tags.find((tag) => terms.some((term) => foldCase(tag).includes(term))) ?? tags[0];
}

// Whether a fragment's title and tags contain every term as typed, rather
// than only its scattered letters.
const containsTerms = (item: Fragment, terms: readonly string[]): boolean => {
  const lower = foldCase(`${item.title} ${item.tags.join(" ")}`);
  return terms.every((term) => lower.includes(term));
};

/**
 * The palette option Enter picks until the arrows move: an index into
 * `items`, or `items.length` for the command listed after them. A command
 * whose label starts with the query outranks snippets that match it only by
 * scattered letters. A label typed in full outranks every snippet except one
 * titled exactly that. A command that would create a snippet named after the
 * query (`namesSnippet`) likewise outranks scattered-letter matches.
 */
export function paletteStart(
  items: readonly Fragment[],
  query: string,
  command: string,
  namesSnippet = false,
): number {
  const terms = searchTerms(query);
  const typed = terms.join(" ");
  const label = foldCase(command);
  // The command creates a snippet titled after the query: it outranks snippets
  // that match only by scattered letters.
  if (namesSnippet && typed)
    return items.some((item) => containsTerms(item, terms)) ? 0 : items.length;
  if (!typed || !label.startsWith(typed)) return 0;
  if (typed === label) {
    const titled = items.findIndex((item) => foldCase(item.title) === label);
    return titled >= 0 ? titled : items.length;
  }
  return items.some((item) => containsTerms(item, terms)) ? 0 : items.length;
}

/**
 * The palette's snippet results: fuzzy matches on title and tags, best first,
 * then most recently edited. When any fragment contains every term as typed,
 * fragments that match only by scattered letters are left out.
 */
export function paletteMatches(entries: readonly Fragment[], query: string, limit = 8): Fragment[] {
  const terms = searchTerms(query);
  const scores = new Map<string, number>();
  const whole = new Set<string>();
  for (const item of entries) {
    const score = matchScore(`${item.title} ${item.tags.join(" ")}`, query);
    if (score < 0) continue;
    scores.set(item.path, score);
    if (containsTerms(item, terms)) whole.add(item.path);
  }
  return entries
    .filter((item) => (whole.size > 0 ? whole.has(item.path) : scores.has(item.path)))
    .sort(
      (a, b) => (scores.get(b.path) ?? 0) - (scores.get(a.path) ?? 0) || b.modified - a.modified,
    )
    .slice(0, limit);
}

/**
 * The title the palette's create command offers for a query: the query as a
 * rename would read it (trimmed, without ".md"), unless it is empty, already a
 * fragment's title (ignoring case), or the start of the command's own label,
 * which reads as looking for the command rather than naming a snippet.
 */
export function paletteNewTitle(
  entries: readonly Fragment[],
  query: string,
  command: string,
): Option.Option<string> {
  const title = query.trim().replace(/\.md$/i, "").trim();
  if (!title) return Option.none();
  const typed = searchTerms(query).join(" ");
  if (foldCase(command).startsWith(typed)) return Option.none();
  const lower = foldCase(title);
  return entries.some((item) => foldCase(item.title.trim()) === lower)
    ? Option.none()
    : Option.some(title);
}
