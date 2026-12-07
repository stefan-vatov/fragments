/** Tags as stored, plus what the normaliser had to change to store them. */
export interface NormalisedTags {
  tags: string[];
  /** Stored forms of entries that needed more than trimming and lowercasing. */
  adjusted: string[];
  /** Entries Obsidian cannot read as a tag at all (digits only, or nothing left). */
  dropped: string[];
}

// Obsidian reads letters, numbers, `_`, `-`, `/` and emoji in a tag. Spaces end
// a tag; anything else (`+`, `.`, `&`, `#` …) makes the whole value unreadable.
// Emoji include flags (regional indicator pairs), skin-tone modifiers and
// variation selector 16. A zero-width joiner is not readable: it turns the
// whole value into plain text, so it is removed and the emoji it joined stay.
const READABLE =
  /[\p{L}\p{N}\p{M}_\-/\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u{FE0F}]/u;
const readable = (text: string): string =>
  Array.from(text)
    .filter((character) => READABLE.test(character))
    .join("");

const normaliseTag = (entry: string): string =>
  readable(entry.trim().replace(/^#+/, "").replace(/\s+/g, "-"))
    .replace(/\/{2,}/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();

/**
 * Turns a comma-separated tag draft into tags Obsidian recognises: spaces
 * become `-`, characters a tag cannot hold are removed, ASCII-digit-only
 * values are left out, and the rest is lowercased and deduplicated in order.
 */
export function normaliseTags(value: string): NormalisedTags {
  const tags: string[] = [];
  const adjusted: string[] = [];
  const dropped: string[] = [];
  for (const raw of value.split(",")) {
    const plain = raw.trim().replace(/^#+/, "").toLowerCase();
    if (!plain) continue;
    const tag = normaliseTag(raw);
    if (!tag || /^[0-9]+$/.test(tag)) {
      if (!dropped.includes(raw.trim())) dropped.push(raw.trim());
      continue;
    }
    if (tag !== plain && !adjusted.includes(tag)) adjusted.push(tag);
    if (!tags.includes(tag)) tags.push(tag);
  }
  return { tags, adjusted, dropped };
}

/**
 * What the tag field opens with: the note's tags and a trailing separator, so
 * text typed at the end starts a new tag instead of extending the last one.
 */
export const tagDraftFor = (tags: readonly string[]): string =>
  tags.length ? `${tags.join(", ")}, ` : "";

// What the normaliser changed or left out, as clauses of the tag note.
const hintClauses = ({ adjusted, dropped }: NormalisedTags): string[] => [
  ...(adjusted.length ? [`saved as ${adjusted.map((tag) => `#${tag}`).join(" ")}`] : []),
  ...(dropped.length ? [`left out ${dropped.join(", ")}`] : []),
];

const sentence = (clauses: readonly string[]): string => {
  const text = clauses.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** The quiet note shown after a commit that changed the typed tags, if any. */
export function tagHint(normalised: NormalisedTags): string | null {
  if (!normalised.adjusted.length && normalised.dropped.length)
    return `Not tags, left out: ${normalised.dropped.join(", ")}`;
  const clauses = hintClauses(normalised);
  return clauses.length ? sentence(clauses) : null;
}

const sameOrder = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((tag, index) => tag === b[index]);

/**
 * The note after a commit: an existing tag the commit dropped is named, as
 * replaced when a new tag extends or shortens it (typing on after deleting the
 * separator) and as removed otherwise, followed by what the normaliser changed.
 * Tags compare in their written form. `unreadable` holds values in the note's
 * tag list that are not tags at all (an unquoted year): a commit that writes
 * the tags drops them, so each is named as removed unless typed again.
 */
export function tagCommitNote(
  previous: readonly string[],
  normalised: NormalisedTags,
  unreadable: readonly string[] = [],
): string | null {
  const writes = !sameOrder(previous, normalised.tags);
  const lost = writes
    ? unreadable.flatMap((value) =>
        normalised.dropped.includes(value) ? [] : [`removed #${value}`],
      )
    : [];
  const before = normaliseTags(previous.join(",")).tags;
  const added = normalised.tags.filter((tag) => !before.includes(tag));
  const used = new Set<string>();
  const changes = before
    .filter((tag) => !normalised.tags.includes(tag))
    .map((tag) => {
      const replacement = added.find(
        (candidate) =>
          !used.has(candidate) && (candidate.startsWith(tag) || tag.startsWith(candidate)),
      );
      if (replacement === undefined) return `removed #${tag}`;
      used.add(replacement);
      return `replaced #${tag} with #${replacement}`;
    });
  const named = [...changes, ...lost];
  return named.length ? sentence([...named, ...hintClauses(normalised)]) : tagHint(normalised);
}
