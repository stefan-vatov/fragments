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

/** The quiet note shown after a commit that changed the typed tags, if any. */
export function tagHint({ adjusted, dropped }: NormalisedTags): string | null {
  const saved = adjusted.length ? `Saved as ${adjusted.map((tag) => `#${tag}`).join(" ")}` : "";
  const left = dropped.length ? `left out ${dropped.join(", ")}` : "";
  if (saved && left) return `${saved} · ${left}`;
  if (saved) return saved;
  if (left) return `Not tags, left out: ${dropped.join(", ")}`;
  return null;
}
