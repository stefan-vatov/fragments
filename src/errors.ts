import { Match } from "effect";

// Node file errors read "EACCES: permission denied, open '/vault/Note.md'"
// (rename adds " -> '/vault/Other.md'"). Obsidian passes them through, so a
// failed write would show a system code and an absolute path.
const FILE_ERROR = /\b(E[A-Z]+): [^,]*(?:, \w+(?: '([^']*)'(?: -> '[^']*')?)?)?/;

type Target = "note" | "folder" | "file";

const targetOf = (path: string | undefined): Target =>
  path === undefined ? "file" : /\.md$/i.test(path) ? "note" : "folder";

const reasonFor = (code: string, target: Target): string | undefined =>
  Match.value(code).pipe(
    Match.when(
      (value) => value === "EACCES" || value === "EPERM",
      () =>
        target === "file"
          ? "Fragments isn’t allowed to change this file. Check its permissions, then try again."
          : `This ${target} is read-only. Check its permissions, then try again.`,
    ),
    Match.when("EROFS", () => "The vault’s drive is read-only. Make it writable, then try again."),
    Match.when(
      "ENOENT",
      () =>
        `This ${target} no longer exists. It was moved or deleted outside Fragments; copy your text if you need it.`,
    ),
    Match.when("ENOSPC", () => "The drive is full. Free up some space, then try again."),
    Match.orElse(() => undefined),
  );

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * A failure message a person can act on: a known file system error becomes a
 * plain reason with a next step and loses its code and path. Text before the
 * error ("The note was renamed, but its title was not saved: …") is kept.
 * Other messages are returned unchanged.
 */
export function plainError(message: string): string {
  const match = FILE_ERROR.exec(message);
  if (!match) return message;
  const [raw, code = "", path] = match;
  const reason = reasonFor(code, targetOf(path));
  if (reason === undefined) return message;
  const before = message
    .slice(0, match.index)
    .replace(/^Error: /, "")
    .replace(/[:\s]+$/, "");
  const after = message.slice(match.index + raw.length).trim();
  const text = before ? `${before}: ${lowerFirst(reason)}` : reason;
  return after ? `${text} ${after}` : text;
}

/** The plain message for a failure, whatever was thrown. */
export const errorText = <E>(error: E): string =>
  plainError(error instanceof Error ? error.message : String(error).replace(/^Error: /, ""));
