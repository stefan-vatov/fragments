import { Match } from "effect";
import type { SearchScope } from "./search";

/** What the list says, and offers, when it has no rows. */
export type ListEmptyState =
  | { kind: "no-match"; message: string; searchAll: boolean }
  | { kind: "empty-collection"; message: string }
  | { kind: "empty-scope"; message: string }
  | { kind: "empty-library"; message: string };

const QUERY_LIMIT = 32;

// Echoed queries are cut by characters a person sees, not UTF-16 units.
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const shorten = (text: string): string => {
  const characters = Array.from(segmenter.segment(text), (part) => part.segment);
  return characters.length > QUERY_LIMIT
    ? `${characters.slice(0, QUERY_LIMIT - 1).join("")}…`
    : text;
};

/** The line shown when a search for `query` finds no snippets. */
export const noSnippetsMatch = (query: string): string =>
  `No snippets match “${shorten(query.trim())}”`;

/** The header search's line when no title or tag matches `query`. */
export const noTitlesOrTagsMatch = (query: string): string =>
  `No titles or tags match “${shorten(query.trim())}”. Search body text from the list.`;

/**
 * Picks the empty list's copy by its cause: a query or tag that matched nothing,
 * a scope that holds nothing yet, or an empty library.
 */
export function listEmptyState(
  scope: SearchScope,
  query: string,
  tagFilter: string,
): ListEmptyState {
  const searchAll = scope.kind !== "all";
  const trimmed = query.trim();
  if (trimmed) return { kind: "no-match", message: noSnippetsMatch(trimmed), searchAll };
  if (tagFilter)
    return {
      kind: "no-match",
      message: `No snippets tagged #${shorten(tagFilter)} here`,
      searchAll,
    };
  return Match.value(scope.kind).pipe(
    Match.when("collection", () => ({
      kind: "empty-collection" as const,
      message: `No snippets in ${scope.value ?? ""} yet.`,
    })),
    Match.when("starred", () => ({
      kind: "empty-scope" as const,
      message: "Nothing starred yet. Star a snippet to pin it here.",
    })),
    Match.when("recent", () => ({
      kind: "empty-scope" as const,
      message: "Nothing edited in the last 30 days.",
    })),
    Match.when("tag", () => ({
      kind: "empty-scope" as const,
      message: `No snippets tagged #${scope.value ?? ""}.`,
    })),
    Match.when("all", () => ({ kind: "empty-library" as const, message: "No snippets yet." })),
    Match.exhaustive,
  );
}
