import { Effect, Result, Option, Schema } from "effect";
import {
  getFrontMatterInfo,
  normalizePath,
  TFile,
  TFolder,
  type App,
  type TAbstractFile,
} from "obsidian";
import { plainPreview } from "./preview";
import { collectionOf, movedCollection } from "./collection-scope";
import type { LedgerEvent, Origin } from "./draft-ledger";

export interface Fragment {
  path: string;
  title: string;
  collection: string;
  tags: string[];
  /** Values in the tag list that are not tags (an unquoted year); not shown. */
  unreadableTags?: string[];
  starred: boolean;
  language: string;
  modified: number;
  preview: string;
  searchText: string;
}

export interface LibrarySettings {
  folder: string;
}

/** A rename/move moved the file but could not persist its new title. */
export class TitleWriteError extends Error {
  readonly nextPath: string;
  constructor(message: string, nextPath: string) {
    super(message);
    this.name = "TitleWriteError";
    this.nextPath = nextPath;
  }
}

/** The editing buffer that produced a body write; identifies who owns a queued save. */
export interface DraftIdentity {
  readonly path: string | null;
}

export class ScratchpadConflictError extends Error {
  constructor() {
    super(
      "The scratchpad changed outside Fragments. Copy your text, then choose Reload from disk to load the file.",
    );
    this.name = "ScratchpadConflictError";
  }
}

/** A fragment's file changed on disk after the draft being saved was based on it. */
export class FragmentConflictError extends Error {
  constructor() {
    super("This note changed outside Fragments. Copy your draft, or load the file version.");
    this.name = "FragmentConflictError";
  }
}

const SCRATCHPAD_NAME = "_fragments-scratchpad.md";

const cleanFolder = (folder: string): string =>
  normalizePath(folder.trim()).replace(/^\/+|\/+$/g, "");
const bodyOf = (source: string): string => {
  const info = getFrontMatterInfo(source);
  return info.exists ? source.slice(info.contentStart).replace(/^\r?\n/, "") : source;
};
const utf8Length = (value: string): number => new TextEncoder().encode(value).length;
const run = async <A>(operation: () => Promise<A>): Promise<A> => {
  const result = await Effect.runPromise(
    Effect.result(Effect.tryPromise({ try: operation, catch: (error) => error })),
  );
  if (Result.isSuccess(result)) return result.success;
  return Promise.reject(
    result.failure instanceof Error ? result.failure : new Error(String(result.failure)),
  );
};
const toPromise = <A>(result: Result.Result<A, Error>): Promise<A> =>
  Result.match(result, {
    onFailure: (error) => Promise.reject(error),
    onSuccess: (value) => Promise.resolve(value),
  });

const validateSegments = (segments: string[]): Result.Result<string[], Error> =>
  segments.some((segment) => segment === "." || segment === "..")
    ? Result.fail(new Error("Collection names can’t contain “.” or “..” segments."))
    : Result.succeed(segments);

const scratchpadFile = (file: TAbstractFile): Result.Result<TFile, Error> =>
  file instanceof TFile
    ? Result.succeed(file)
    : Result.fail(new Error("The scratchpad path is not a Markdown file."));

const renameTitle = (title: string): Result.Result<string, Error> => {
  const requested = title.trim().replace(/\.md$/i, "").trim();
  return requested ? Result.succeed(requested) : Result.fail(new Error("Enter a title."));
};

const renameDestination = (path: string, scratchpad: string): Result.Result<string, Error> => {
  if (utf8Length(path.slice(path.lastIndexOf("/") + 1)) > 252)
    return Result.fail(new Error("That title is too long for a file name."));
  return path.toLowerCase() === scratchpad.toLowerCase()
    ? Result.fail(new Error("That title is reserved for the scratchpad."))
    : Result.succeed(path);
};

const moveDestination = (path: string, scratchpad: string): Result.Result<string, Error> =>
  path.toLowerCase() === scratchpad.toLowerCase()
    ? Result.fail(new Error("That filename is reserved for the scratchpad."))
    : Result.succeed(path);

// Characters Windows refuses in a folder name. They are reported, not replaced:
// a silently renamed collection would not be the one the user asked for.
const FOLDER_CHARACTERS = /[\\:*?"<>|]/;

const checkSegment = (segment: string): Result.Result<string, Error> => {
  if (FOLDER_CHARACTERS.test(segment))
    return Result.fail(new Error('Collection names can’t contain \\ : * ? " < > |.'));
  // Obsidian hides dot folders, so the collection would vanish from the vault.
  if (segment.startsWith("."))
    return Result.fail(
      new Error("Collection names can’t start with “.”; Obsidian hides those folders."),
    );
  // Windows drops a trailing dot or space, so the folder would not keep this name.
  if (/[. ]$/.test(segment))
    return Result.fail(
      new Error("Collection names can’t end with “.” or a space; Windows removes them."),
    );
  // Windows reserves device names with or without an extension ("con.txt").
  if (RESERVED_NAMES.has((segment.split(".")[0] ?? "").toLowerCase()))
    return Result.fail(new Error(`“${segment}” is reserved on Windows.`));
  if (utf8Length(segment) > 200)
    return Result.fail(
      new Error(
        "Each folder in a collection name must fit in 200 bytes; accented and non-Latin letters take 2–4 bytes each.",
      ),
    );
  return Result.succeed(segment);
};

/**
 * The library-relative folder for a requested collection name. Names compare
 * without case against `existing` collections (case-insensitive file systems
 * and sync would merge "Shell" and "shell"): an existing parent keeps its
 * spelling, and an existing collection is refused.
 */
export const collectionPath = (
  name: string,
  existing: readonly string[],
): Result.Result<string, Error> => {
  const segments = name
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);
  return Result.flatMap(validateSegments(segments), (parts) => {
    if (parts.length === 0) return Result.fail(new Error("Enter a collection name."));
    const checked = Result.all(parts.map(checkSegment));
    return Result.flatMap(checked, (valid) => {
      const known = new Map(existing.map((collection) => [collection.toLowerCase(), collection]));
      let path = "";
      for (const part of valid) {
        const requested = path ? `${path}/${part}` : part;
        path = known.get(requested.toLowerCase()) ?? requested;
      }
      const taken = known.get(path.toLowerCase());
      return taken === undefined
        ? Result.succeed(path)
        : Result.fail(new Error(`A collection named “${taken}” already exists.`));
    });
  });
};

const decodeString = Schema.decodeUnknownOption(Schema.String);
const decodeBoolean = Schema.decodeUnknownOption(Schema.Boolean);
const decodeBooleanText = Schema.decodeUnknownOption(
  Schema.Literals(["true", "yes", "1", "false", "no", "0"]),
);
const decodeBooleanNumber = Schema.decodeUnknownOption(Schema.Literals([1, 0]));
const decodeTags = Schema.decodeUnknownOption(
  Schema.Union([Schema.Array(Schema.Unknown), Schema.String]),
);

// Windows refuses these device names even with an extension.
const RESERVED_NAMES = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  ...Array.from({ length: 9 }, (_, index) => `com${index + 1}`),
  ...Array.from({ length: 9 }, (_, index) => `lpt${index + 1}`),
]);

/** Turns a requested title into a file name every supported platform accepts. */
const safeFileName = (name: string): string => {
  let cleaned = "";
  for (const character of name) {
    // Control characters have no place in a file name.
    const code = character.codePointAt(0) ?? 0;
    cleaned += code < 0x20 || code === 0x7f ? " " : character;
  }
  cleaned = cleaned
    // The nine characters Windows refuses.
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim()
    // Windows strips trailing dots and spaces before adding the extension.
    .replace(/[. ]+$/, "");
  if (!cleaned) return "Untitled";
  if (RESERVED_NAMES.has(cleaned.toLowerCase())) return `_${cleaned}`;
  return cleaned;
};

interface RawFrontmatter {
  title?: unknown;
  tags?: unknown;
  starred?: unknown;
  language?: unknown;
}

interface ParsedMetadata {
  title?: string;
  tags: string[];
  unreadableTags: string[];
  starred: boolean;
  language: string;
}

function parseMetadata(raw: RawFrontmatter | undefined): ParsedMetadata {
  const tagValue = Option.getOrElse(decodeTags(raw?.tags), () => [] as unknown[]);
  // Split scalar tags on commas only: the write path joins tags with commas, so
  // whitespace must stay inside a tag for the round-trip to be lossless. An
  // array is decoded element-wise: one malformed member (an unquoted year, a
  // nested list) must not discard the valid tags around it.
  const values: string[] = Schema.is(Schema.String)(tagValue)
    ? tagValue.split(",")
    : [...tagValue].filter((tag): tag is string => Schema.is(Schema.String)(tag));
  // A number or boolean in the list (`[keep, 2024]`) is no tag Obsidian reads,
  // but it is in the file: keep it, so a commit that drops it can say so.
  const unreadableTags = Schema.is(Schema.String)(tagValue)
    ? []
    : [
        ...new Set(
          [...tagValue].flatMap((tag) =>
            Schema.is(Schema.Union([Schema.Finite, Schema.Boolean]))(tag) ? [String(tag)] : [],
          ),
        ),
      ];
  const title = Option.getOrUndefined(decodeString(raw?.title));
  // Tools that write frontmatter do not all agree on booleans: Obsidian's parser
  // yields a string for `starred: "true"` and for YAML-1.1 spellings like `yes`.
  const starredValue = Option.getOrUndefined(decodeBoolean(raw?.starred));
  const starredText = Option.getOrUndefined(decodeBooleanText(raw?.starred));
  const starredNumber = Option.getOrUndefined(decodeBooleanNumber(raw?.starred));
  // Tags are case-insensitive (as in Obsidian). Canonicalise once here so the
  // sidebar counts, the tag scope filter and search all agree on one value.
  return {
    title,
    unreadableTags,
    // The write path joins tags with commas and the UI renders one chip per entry,
    // so a repeated tag would show twice and inflate the sidebar counts. Collapse
    // duplicates after canonicalisation, keeping first-occurrence order.
    tags: [
      ...new Set(
        values.flatMap((tag) => {
          const canonical = tag.trim().replace(/^#/, "").toLowerCase();
          return canonical === "" ? [] : [canonical];
        }),
      ),
    ],
    starred:
      starredValue ??
      (starredNumber === 1 ||
        starredText === "true" ||
        starredText === "yes" ||
        starredText === "1"),
    language:
      Option.getOrElse(decodeString(raw?.language), () => "plaintext").trim() || "plaintext",
  };
}

export class FragmentLibrary {
  private readonly fragments = new Map<string, Fragment>();
  private readonly bodyIndex = new Map<string, string>();
  private readonly bodyStamps = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private readonly moveListeners = new Set<(from: string, to: string) => void>();
  private readonly renameListeners = new Set<(from: string, to: string) => void>();
  private readonly ledgerListeners = new Set<(event: LedgerEvent<TFile>) => void>();
  // Paths Fragments itself is creating, renaming or moving a note to: a vault
  // event for one is Fragments' own arrival, not a re-creation.
  private readonly localTargets = new Map<string, number>();
  // The library folder's new path while a rename of it (or of a folder above
  // it) is being applied: its notes stay inside the library.
  private movedRoot: string | null = null;
  // Folder moves inside the library whose notes are still being re-keyed,
  // by vault path, as library-relative [from, to].
  private readonly pendingMoves = new Map<string, [string, string]>();
  private revision = 0;
  private generation = 0;
  private readonly pending = new Map<string, Promise<void>>();
  // The body last written per path, tagged with the draft that wrote it. A
  // second window's snapshot shares this library instance, so the body alone
  // cannot distinguish our own queued write from a newer save elsewhere.
  private readonly written = new Map<string, { body: string; owner?: DraftIdentity }>();
  private collectionsCache: { revision: number; names: string[] } | null = null;
  private folderExistsCache: { revision: number; exists: boolean } | null = null;
  private readonly reads = new Map<string, number>();
  // Body edits are tracked separately: a star/tag/title write also bumps the
  // file's mtime, which would otherwise make the note look newly edited.
  private readonly edited = new Map<string, number>();
  private readonly reading = new Set<string>();
  private readonly relocations = new Map<string, string>();
  private readonly retryTimers = new Set<string>();
  private readonly retryCounts = new Map<string, number>();
  // Paths whose body read failed past the retry budget: the row must not claim
  // it is still indexing forever.
  private readonly failedIndex = new Set<string>();

  constructor(
    private readonly app: App,
    private readonly settings: LibrarySettings,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Listens for collections renamed or moved within the library outside
   * Fragments, with library-relative names, so a view scoped to one can follow it.
   * A move is announced once its notes are indexed under the new path.
   */
  onCollectionMoved = (listener: (from: string, to: string) => void): (() => void) => {
    this.moveListeners.add(listener);
    return () => this.moveListeners.delete(listener);
  };

  /**
   * Listens for the vault changes that decide which note a draft belongs to,
   * in the order the vault reported them (see `draft-ledger.ts`).
   */
  onLedgerEvent = (listener: (event: LedgerEvent<TFile>) => void): (() => void) => {
    this.ledgerListeners.add(listener);
    return () => this.ledgerListeners.delete(listener);
  };

  private announce(event: LedgerEvent<TFile>): void {
    for (const listener of this.ledgerListeners) listener(event);
  }

  private origin(path: string): Origin {
    return this.localTargets.has(path) ? "local" : "external";
  }

  // Marks `path` as Fragments' own destination while `operation` runs.
  private async arriving<A>(path: string, operation: () => Promise<A>): Promise<A> {
    this.localTargets.set(path, (this.localTargets.get(path) ?? 0) + 1);
    return operation().finally(() => {
      const count = (this.localTargets.get(path) ?? 1) - 1;
      if (count > 0) this.localTargets.set(path, count);
      else this.localTargets.delete(path);
    });
  }

  // Whether a note at `path` belongs to the library, counting a library
  // folder whose rename is still being applied.
  private insideAfterMoves(path: string): boolean {
    if (this.contains(path)) return true;
    const root = this.movedRoot;
    return (
      root !== null &&
      path.startsWith(`${root}/`) &&
      path.endsWith(".md") &&
      path.toLowerCase() !== `${root}/${SCRATCHPAD_NAME}`.toLowerCase()
    );
  }

  /**
   * A vault folder was renamed or moved; its notes follow in later events. Only
   * a collection that stays inside the library is tracked: renaming the library
   * folder itself keeps every collection name, and a collection moved out of
   * it is gone.
   */
  folderMoved = (from: string, to: string): void => {
    const root = this.folder();
    const rootMoved = root === from || root.startsWith(`${from}/`);
    if (rootMoved) this.movedRoot = `${to}${root.slice(from.length)}`;
    this.announce({
      _tag: "FolderRenamed",
      from,
      to,
      inside: rootMoved || to === root || to.startsWith(`${root}/`),
    });
    Option.match(Option.all([collectionOf(root, from), collectionOf(root, to)]), {
      onNone: () => undefined,
      onSome: (move) => {
        this.pendingMoves.set(from, move);
      },
    });
  };

  /** The folder move from `from` has been applied: announce it. */
  folderMoveApplied = (from: string): void => {
    const move = this.pendingMoves.get(from);
    if (!move) return;
    this.pendingMoves.delete(from);
    for (const listener of this.moveListeners) listener(...move);
  };

  /** Whether collection `name` is inside a folder move not yet applied. */
  movePending = (name: string): boolean =>
    [...this.pendingMoves.values()].some(([from, to]) =>
      Option.isSome(movedCollection(name, from, to)),
    );

  snapshot = (): number => this.revision;
  entries = (): Fragment[] => [...this.fragments.values()];
  folder = (): string => cleanFolder(this.settings.folder) || "Fragments";
  scratchpadPath = (): string => `${this.folder()}/${SCRATCHPAD_NAME}`;
  // Whether the configured library folder exists in the vault; the sidebar
  // flags a missing folder instead of looking like an empty library. Cached per
  // revision so a re-render does not walk the vault again.
  folderExists = (): boolean => {
    if (this.folderExistsCache?.revision === this.revision) return this.folderExistsCache.exists;
    const exists = this.app.vault.getAbstractFileByPath(this.folder()) instanceof TFolder;
    this.folderExistsCache = { revision: this.revision, exists };
    return exists;
  };
  // Whether the pad file exists yet; the header must not claim it is saved
  // before the first write creates it.
  // A body whose read has not finished has no known preview; the list shows a
  // neutral state instead of claiming there is no content.
  indexing = (path: string): boolean =>
    this.reading.has(path) || (!this.bodyStamps.has(path) && !this.failedIndex.has(path));

  hasScratchpad = (): boolean =>
    this.app.vault.getAbstractFileByPath(this.scratchpadPath()) instanceof TFile;
  // An external change to the pad file must re-render the open session; the
  // fragment index is unaffected.
  scratchpadChanged = (): void => {
    this.emit();
  };
  // The body the index most recently read for a path, so callers can tell
  // whether a change they are reacting to is one they already hold.
  indexedBody = (path: string): string | undefined => this.bodyIndex.get(path);
  // The raw file stamp lets callers tell the file a draft was written against
  // from a different file re-created at the same path.
  fileStamp = (path: string): number | undefined => {
    const file = this.app.vault.getAbstractFileByPath(this.resolvePath(path));
    return file instanceof TFile ? file.stat.mtime : undefined;
  };
  /** The note file at `path`, if one exists there now. */
  noteFile = (path: string): Option.Option<TFile> => {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? Option.some(file) : Option.none();
  };
  // The file object behind a path. Obsidian keeps it through edits and renames,
  // so a different object means the path was deleted and re-created; the mtime
  // cannot tell those apart, because any edit moves it.
  fileAt = (path: string): TFile | undefined => {
    const file = this.app.vault.getAbstractFileByPath(this.resolvePath(path));
    return file instanceof TFile ? file : undefined;
  };
  // An external rename moves the file; in-flight drafts and mutations addressed
  // to the old path must land on the file that now exists. Existing entries are
  // rewritten so a chain (A->B->C) never leaves A pointing at a missing path.
  relocate = (from: string, to: string): void => {
    if (from === to) {
      this.relocations.delete(from);
      return;
    }
    this.occupied(to);
    for (const [key, value] of this.relocations) {
      if (value === from) this.relocations.set(key, to);
    }
    this.relocations.set(from, to);
    for (const [key, value] of this.relocations) if (key === value) this.relocations.delete(key);
  };
  /**
   * An external rename moved a note: its old path leaves the index, writes
   * addressed to it land on the new file, and the record of our last write and
   * the writes still queued follow the note, so the open draft's next save is
   * not mistaken for a conflict with its own earlier save.
   */
  renamed = (file: TFile, from: string): void => {
    const to = file.path;
    const written = this.written.get(from);
    const queued = this.pending.get(from);
    const entry = this.fragments.get(from);
    const body = this.bodyIndex.get(from);
    const stamp = this.bodyStamps.get(from);
    this.evict(from);
    this.relocate(from, to);
    if (written) this.written.set(to, written);
    // The note keeps its row through the rename: it is re-keyed in the same
    // tick, so the list never shows it gone.
    if (entry && this.contains(to)) {
      this.fragments.set(to, { ...entry, path: to });
      if (body !== undefined) this.bodyIndex.set(to, body);
      if (stamp !== undefined) this.bodyStamps.set(to, stamp);
      this.updateMetadata(file);
      void this.indexBody(file);
    } else if (this.contains(to)) void this.refresh(file);
    this.announce({
      _tag: "Renamed",
      file,
      from,
      to,
      inside: this.insideAfterMoves(to),
      origin: this.origin(to),
    });
    for (const listener of this.renameListeners) listener(from, to);
    this.emit();
    if (!queued || this.pending.has(to)) return;
    this.pending.set(to, queued);
    void queued
      .catch(() => undefined)
      .then(() => {
        if (this.pending.get(to) === queued) this.pending.delete(to);
      });
  };
  /** Listens for notes renamed or moved through Obsidian, by vault path. */
  onNoteRenamed = (listener: (from: string, to: string) => void): (() => void) => {
    this.renameListeners.add(listener);
    return () => this.renameListeners.delete(listener);
  };
  relocation = (path: string): string | undefined => this.relocations.get(path);
  // A file now exists at `path`: it is no longer a moved note's old path, so a
  // redirect from it would read and write another note's file.
  private occupied(path: string): void {
    this.relocations.delete(path);
  }
  contains = (path: string): boolean => {
    const folder = this.folder();
    return (
      path.startsWith(`${folder}/`) &&
      path.endsWith(".md") &&
      // Case-insensitive vaults resolve the case variant to the pad file.
      path.toLowerCase() !== `${folder}/${SCRATCHPAD_NAME}`.toLowerCase()
    );
  };

  // Unloading the plugin must stop an in-flight load: the generation bump makes
  // its batch loop exit and suppresses further emits.
  cancel = (): void => {
    this.generation += 1;
  };

  async load(carry?: ReadonlyArray<readonly [string, string]>): Promise<void> {
    const generation = ++this.generation;
    // Paths are rebuilt from scratch; stale moves from a previous folder or
    // session must not redirect writes. A caller that knows the files moved
    // (an external folder rename) hands their new locations back in.
    this.relocations.clear();
    for (const [from, to] of carry ?? []) this.relocations.set(from, to);
    this.movedRoot = null;
    // A saved setting may predate this canonicalisation (or the folder may
    // have been renamed with different case). Adopt the vault's casing when an
    // existing folder matches, so the library never silently empties.
    this.settings.folder = this.existingFolder(this.folder()) ?? this.folder();
    this.fragments.clear();
    // A carried note is the same note under a new path: the body this library
    // last wrote there is still its own, so a queued flush of the same draft
    // must not read it back as an external edit.
    const carried = new Set((carry ?? []).flat());
    for (const key of this.written.keys()) if (!carried.has(key)) this.written.delete(key);
    const files = this.app.vault.getMarkdownFiles().filter((file) => this.contains(file.path));
    // Bodies survive a reload while their file is unchanged: switching folders
    // or renaming an unrelated folder must not re-read the whole corpus.
    const present = new Set(files.map((file) => file.path));
    for (const key of this.bodyIndex.keys()) {
      if (present.has(key)) continue;
      this.bodyIndex.delete(key);
      this.bodyStamps.delete(key);
    }
    for (const file of files) this.updateMetadata(file);
    this.emit();
    const batchSize = 16;
    for (
      let offset = 0;
      offset < files.length && generation === this.generation;
      offset += batchSize
    ) {
      await Promise.all(
        files.slice(offset, offset + batchSize).map((file) => this.indexBody(file)),
      );
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
    // One emit once the bodies are indexed; a per-batch emit would make the app
    // rebuild search entries, tags and collection counts for every batch.
    if (generation === this.generation) this.emit();
  }

  async refresh(file: TFile): Promise<void> {
    // The pad is not a fragment, but an open pad must see its external edits.
    if (file.path.toLowerCase() === this.scratchpadPath().toLowerCase()) {
      this.scratchpadChanged();
      return;
    }
    this.occupied(file.path);
    if (!this.contains(file.path)) {
      this.announce({
        _tag: "Arrived",
        file,
        path: file.path,
        inside: this.insideAfterMoves(file.path),
        origin: this.origin(file.path),
        title: file.basename,
      });
      return;
    }
    // A refresh means the file changed (create/modify/rename); the mtime check
    // in indexBody is only a reload optimisation, not a change signal.
    this.bodyStamps.delete(file.path);
    // A real change deserves a fresh retry budget.
    this.failedIndex.delete(file.path);
    this.retryCounts.delete(file.path);
    this.updateMetadata(file);
    this.announce({
      _tag: "Arrived",
      file,
      path: file.path,
      inside: true,
      origin: this.origin(file.path),
      title: this.fragments.get(file.path)?.title ?? file.basename,
    });
    await this.indexBody(file);
    this.emit();
  }

  /** A file or folder was deleted: its notes leave the index, and their drafts are kept. */
  remove(path: string): void {
    const changed = this.evict(path);
    this.announce({ _tag: "Deleted", path });
    if (changed) this.emit();
  }

  /** A moved folder's old path leaves the index; its notes are re-read under the new one. */
  forgetMoved(path: string): void {
    if (this.evict(path)) this.emit();
  }

  private evict(path: string): boolean {
    // Obsidian emits one event for a renamed or deleted folder, not one per
    // descendant file, so evict every indexed path at or below it.
    this.collectionsCache = null;
    this.folderExistsCache = null;
    let changed = false;
    for (const key of this.fragments.keys()) {
      if (key !== path && !key.startsWith(`${path}/`)) continue;
      this.bodyIndex.delete(key);
      this.bodyStamps.delete(key);
      this.written.delete(key);
      this.failedIndex.delete(key);
      this.retryCounts.delete(key);
      // Keep the counter monotonic instead of deleting it: a read that started
      // before this removal must never match the sequence of a later read that
      // reuses the same path, or the deleted file's body would be applied to
      // the re-created one.
      this.reads.set(key, (this.reads.get(key) ?? 0) + 1);
      changed = this.fragments.delete(key) || changed;
    }
    for (const [from, to] of this.relocations) {
      if (from === path || from.startsWith(`${path}/`) || to === path || to.startsWith(`${path}/`))
        this.relocations.delete(from);
    }
    return changed;
  }

  /** Reads a note's body from its file, after the writes queued for it. */
  async readNote(file: TFile): Promise<string> {
    await this.pending.get(file.path)?.catch(() => undefined);
    const live = this.liveFile(file);
    if (Result.isFailure(live)) return Promise.reject(live.failure);
    return bodyOf(await run(() => this.app.vault.cachedRead(live.success)));
  }

  async read(path: string): Promise<string> {
    // Switching back to a note must read after its queued draft saves finish.
    await this.pending.get(this.resolvePath(path))?.catch(() => undefined);
    const fileResult = this.file(path);
    if (Result.isFailure(fileResult)) return Promise.reject(fileResult.failure);
    const file = fileResult.success;
    return bodyOf(await run(() => this.app.vault.cachedRead(file)));
  }

  async readScratchpad(path: string): Promise<string> {
    // Reopening the pad must read after any save queued for the same path has
    // landed, the same way read() does for a fragment body. Otherwise a fresh
    // session adopts the pre-save text as its baseline and can overwrite it.
    await this.pending.get(path)?.catch(() => undefined);
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file) return "";
    const checked = scratchpadFile(file);
    if (Result.isFailure(checked)) return Promise.reject(checked.failure);
    return run(() => this.app.vault.read(checked.success));
  }

  async saveScratchpad(path: string, text: string, expected: string): Promise<void> {
    await this.queue(path, async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!file) {
        const state = expected
          ? Result.fail(new Error("The scratchpad file was removed outside Fragments."))
          : Result.succeed(undefined);
        await toPromise(state);
        await this.ensureFolder(path.slice(0, path.lastIndexOf("/")));
        await run(() => this.app.vault.create(path, text));
        return;
      }
      const checked = await toPromise(scratchpadFile(file));
      await run(() =>
        this.app.vault.process(checked, (source) => {
          return Result.getOrThrowWith(
            source !== expected ? Result.fail(new ScratchpadConflictError()) : Result.succeed(text),
            (error) => error,
          );
        }),
      );
    });
  }

  /**
   * Creates an empty fragment and resolves with its path. Without a title it is
   * an "Untitled snippet"; a title is read and checked the way a rename reads
   * it, and a taken one gets a number.
   */
  async create(collection = "", title?: string): Promise<string> {
    const folder = collection ? `${this.folder()}/${collection}` : this.folder();
    const named = title === undefined ? undefined : await this.newTitle(folder, title);
    await this.ensureFolder(folder);
    const path = named?.path ?? this.untitledPath(folder);
    const shown = named?.title ?? path.split("/").pop()?.slice(0, -3);
    await this.arriving(path, async () => {
      const file = await run(() =>
        this.app.vault.create(
          path,
          `---\ntitle: ${JSON.stringify(shown)}\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\n`,
        ),
      );
      await this.refresh(file);
    });
    return path;
  }

  private untitledPath(folder: string): string {
    const base = "Untitled snippet";
    let path = `${folder}/${base}.md`;
    let number = 2;
    while (this.app.vault.getAbstractFileByPath(path)) path = `${folder}/${base} ${number++}.md`;
    return path;
  }

  // A new fragment's title and a free path for it in `folder`.
  private async newTitle(folder: string, title: string): Promise<{ path: string; title: string }> {
    const requested = await toPromise(renameTitle(title));
    const unique = this.availableTitle(requested, "");
    const base = safeFileName(unique);
    let path = `${folder}/${base}.md`;
    // The scratchpad's name is refused, not numbered like a taken one.
    await toPromise(renameDestination(path, this.scratchpadPath()));
    for (let counter = 1; this.occupant(path); counter++)
      path = `${folder}/${base} (${counter}).md`;
    await toPromise(renameDestination(path, this.scratchpadPath()));
    return { path, title: unique };
  }

  /** Writes the body of the fragment at `path`. */
  saveBody(
    path: string,
    body: string,
    expectedBody?: string,
    owner?: DraftIdentity,
  ): Promise<void> {
    return this.writeBody(path, () => this.file(path), body, expectedBody, owner);
  }

  /**
   * Writes a note's body to that note's file, wherever it now is. The write is
   * refused once that file is no longer the one at its path (deleted, or moved
   * out of the library): it never lands in a different file at the note's old
   * path.
   */
  saveNote(file: TFile, body: string, expectedBody: string, owner: DraftIdentity): Promise<void> {
    return this.writeBody(file.path, () => this.liveFile(file), body, expectedBody, owner);
  }

  private async writeBody(
    key: string,
    target: () => Result.Result<TFile, Error>,
    body: string,
    expectedBody?: string,
    owner?: DraftIdentity,
  ): Promise<void> {
    await this.queue(key, async () => {
      const fileResult = target();
      if (Result.isFailure(fileResult)) return Promise.reject(fileResult.failure);
      const file = fileResult.success;
      await run(() =>
        this.app.vault.process(file, (source) => {
          // The file can be deleted and its path re-created while the write
          // waits for the disk; the newcomer is not this note.
          const live = Result.isSuccess(this.liveFile(file));
          // The caller's snapshot may predate a write this library already
          // queued for the same path. Treat the body we last persisted
          // ourselves as current, so our own write is not reported as an
          // external edit.
          const current = bodyOf(source);
          const written = this.written.get(file.path);
          // Only the draft that wrote this body may treat it as current; a
          // different window's snapshot must see it as an external change.
          const ownWrite =
            written !== undefined &&
            written.body === current &&
            owner !== undefined &&
            written.owner === owner;
          const conflict = expectedBody !== undefined && current !== expectedBody && !ownWrite;
          const info = getFrontMatterInfo(source);
          const header = info.exists ? source.slice(0, info.contentStart) : "";
          // Reuse the separator the note already had. Adding one unconditionally
          // inserts a blank line into notes authored without it.
          const after = info.exists ? source.slice(info.contentStart) : "";
          // A file can end exactly at the closing fence with no newline; without
          // a separator the new body would merge into that fence line.
          const separator = after.startsWith("\r\n")
            ? "\r\n"
            : after.startsWith("\n")
              ? "\n"
              : info.exists && after.length === 0
                ? "\n"
                : "";
          const result = !live
            ? Result.fail(new Error("Snippet is no longer available."))
            : conflict
              ? Result.fail(new FragmentConflictError())
              : Result.succeed(`${header}${separator}${body}`);
          return Result.getOrThrowWith(result, (error) => error);
        }),
      );
      this.written.set(file.path, { body, owner });
      this.edited.set(file.path, Date.now());
      await this.refresh(file);
    });
  }

  async updateProperties(
    path: string,
    changes: { tags?: string[]; starred?: boolean; language?: string },
  ): Promise<void> {
    await this.queue(path, async () => {
      const fileResult = this.file(path);
      if (Result.isFailure(fileResult)) return Promise.reject(fileResult.failure);
      const file = fileResult.success;
      const previous = this.fragments.get(path)?.modified;
      await run(() =>
        this.app.fileManager.processFrontMatter(file, (matter) => {
          const frontmatter = matter as { tags?: string[]; starred?: boolean; language?: string };
          if (changes.tags) frontmatter.tags = changes.tags;
          if (changes.starred !== undefined) frontmatter.starred = changes.starred;
          if (changes.language !== undefined) frontmatter.language = changes.language;
        }),
      );
      if (previous !== undefined) this.edited.set(path, previous);
      await this.refresh(file);
    });
  }

  async rename(path: string, title: string): Promise<string> {
    return (await this.renameTitled(path, title)).path;
  }

  /** Renames like `rename`, and also reports the title chosen (a taken one gets a number). */
  async renameTitled(path: string, title: string): Promise<{ path: string; title: string }> {
    const fileResult = this.file(path);
    if (Result.isFailure(fileResult)) return Promise.reject(fileResult.failure);
    const file = fileResult.success;
    // The title doubles as the file base and availablePath appends ".md", so a
    // pasted "Notes.md" must not become "Notes.md.md".
    const requested = await toPromise(renameTitle(title));
    const parent = file.parent?.path ?? this.folder();
    const unique = this.availableTitle(requested, path);
    const safe = safeFileName(unique);
    // The scratchpad's name is refused, not numbered like a taken one.
    await toPromise(renameDestination(`${parent}/${safe}.md`, this.scratchpadPath()));
    const next = this.availablePath(parent, safe, file);
    await toPromise(renameDestination(next, this.scratchpadPath()));
    if (next !== path) {
      await this.arriving(next, async () => {
        await run(() => this.app.fileManager.renameFile(file, next));
        // The file has moved, so re-index it before touching the frontmatter: a
        // rejected frontmatter write must not leave a ghost entry for the old
        // path while the renamed file stays invisible.
        this.evict(path);
        await this.refresh(file);
      });
    }
    const titleResult = await Effect.runPromise(
      Effect.result(
        Effect.tryPromise({
          try: () =>
            this.app.fileManager.processFrontMatter(file, (matter) => {
              const frontmatter = matter as { title?: string };
              frontmatter.title = unique;
            }),
          catch: (error) => error,
        }),
      ),
    );
    if (Result.isFailure(titleResult)) {
      const error = titleResult.failure;
      const reason = error instanceof Error ? error.message : String(error);
      return Promise.reject(
        new TitleWriteError(
          `The note was renamed, but its title was not saved: ${reason}`,
          file.path,
        ),
      );
    }
    await this.refresh(file);
    return { path: file.path, title: unique };
  }

  async move(path: string, collection: string): Promise<string> {
    return (await this.moveTitled(path, collection)).path;
  }

  /**
   * Moves like `move`, and also reports the title the note ends with (a name
   * already used in the collection gets a number). `title` is the note's
   * current title when the caller knows it better than the index, which can
   * still hold the title from before a rename that just finished.
   */
  async moveTitled(
    path: string,
    collection: string,
    title?: string,
  ): Promise<{ path: string; title: string }> {
    const fileResult = this.file(path);
    if (Result.isFailure(fileResult)) return Promise.reject(fileResult.failure);
    const file = fileResult.success;
    const folder = collection ? `${this.folder()}/${collection}` : this.folder();
    await this.ensureFolder(folder);
    const requestedPath = `${folder}/${file.name}`;
    const occupied = this.occupant(requestedPath);
    const current =
      title ?? this.entries().find((entry) => entry.path === path)?.title ?? file.basename;
    const unique = occupied && occupied !== file ? this.availableTitle(current, path) : current;
    const base = unique === current ? safeFileName(file.basename) : safeFileName(unique);
    const next = this.availablePath(folder, base, file);
    await toPromise(moveDestination(next, this.scratchpadPath()));
    if (next === path) return { path, title: current };
    await this.arriving(next, async () => {
      await run(() => this.app.fileManager.renameFile(file, next));
      this.evict(path);
      await this.refresh(file);
    });
    if (unique !== current) {
      const titleResult = await Effect.runPromise(
        Effect.result(
          Effect.tryPromise({
            try: () =>
              this.app.fileManager.processFrontMatter(file, (matter) => {
                const frontmatter = matter as { title?: string };
                frontmatter.title = unique;
              }),
            catch: (error) => error,
          }),
        ),
      );
      if (Result.isFailure(titleResult)) {
        const error = titleResult.failure;
        const reason = error instanceof Error ? error.message : String(error);
        return Promise.reject(
          new TitleWriteError(
            `The note was moved, but its title was not saved: ${reason}`,
            file.path,
          ),
        );
      }
      await this.refresh(file);
    }
    return { path: file.path, title: unique };
  }

  async trash(path: string): Promise<void> {
    const file = this.file(path);
    if (Result.isFailure(file)) return Promise.reject(file.failure);
    await run(() => this.app.fileManager.trashFile(file.success));
    this.remove(path);
  }

  /** Creates a collection and resolves with its library-relative name. */
  async createCollection(name: string): Promise<string> {
    const path = await toPromise(collectionPath(name, this.collections()));
    const target = `${this.folder()}/${path}`;
    const existing = this.app.vault.getAbstractFileByPath(target);
    const available =
      existing && !(existing instanceof TFolder)
        ? Result.fail(new Error("A file with that name already exists."))
        : Result.succeed(target);
    await toPromise(available);
    await this.ensureFolder(target);
    this.emit();
    return path;
  }

  // Folder-only changes (an empty collection appearing or disappearing) touch no
  // fragment, so the collections cache must be dropped and listeners told.
  folderTreeChanged = (): void => {
    this.collectionsCache = null;
    this.folderExistsCache = null;
    this.emit();
  };

  collections(): string[] {
    // The sidebar and the collection <select> both render this list; the folder
    // tree changes far less often than the editor re-renders.
    if (this.collectionsCache?.revision === this.revision) return this.collectionsCache.names;
    const root = this.app.vault.getAbstractFileByPath(this.folder());
    if (!(root instanceof TFolder)) return [];
    const result: string[] = [];
    const visit = (folder: TFolder, prefix: string): void => {
      for (const child of folder.children) {
        if (child instanceof TFolder) {
          const name = prefix ? `${prefix}/${child.name}` : child.name;
          result.push(name);
          visit(child, name);
        }
      }
    };
    visit(root, "");
    result.sort((a, b) => a.localeCompare(b));
    this.collectionsCache = { revision: this.revision, names: result };
    return result;
  }

  async changeFolder(folder: string): Promise<void> {
    const requested = cleanFolder(folder) || "Fragments";
    const found = this.existingFolder(requested);
    const existing = await toPromise(
      found
        ? Result.succeed(found)
        : Result.fail(new Error(`The folder “${requested}” does not exist in this vault.`)),
    );
    // Re-entering the folder that is already active (same path, different case or
    // trailing whitespace) must not clear and re-read the whole library.
    if (existing === this.settings.folder) return;
    this.settings.folder = existing;
    await this.load();
    this.announce({ _tag: "Rescoped", inside: (path) => this.contains(path) });
  }

  private existingFolder(folder: string): string | undefined {
    const folders = this.app.vault.getAllFolders(true);
    const exact = folders.find((entry) => entry.path === folder);
    if (exact) return exact.path;
    const lower = folder.toLowerCase();
    return folders.find((entry) => entry.path.toLowerCase() === lower)?.path;
  }

  private updateMetadata(file: TFile): void {
    const raw = this.app.metadataCache.getFileCache(file)?.frontmatter as
      | RawFrontmatter
      | undefined;
    this.fragments.set(file.path, this.fragmentFrom(file, parseMetadata(raw)));
  }

  // Titles and paths compare without regard to case: macOS and Windows vaults
  // treat "Taken.md" and "taken.md" as one file, and two notes titled "Taken"
  // and "TAKEN" read as duplicates on every platform.
  private availableTitle(title: string, currentPath: string): string {
    const used = new Set(
      this.entries().flatMap((entry) =>
        entry.path === currentPath ? [] : [entry.title.toLowerCase()],
      ),
    );
    let result = title;
    for (let counter = 1; used.has(result.toLowerCase()); counter++)
      result = `${title} (${counter})`;
    return result;
  }

  // The file at `path`, or one whose path differs from it only in case.
  private occupant(path: string): TAbstractFile | null {
    const exact = this.app.vault.getAbstractFileByPath(path);
    if (exact) return exact;
    const lower = path.toLowerCase();
    return (
      this.app.vault.getMarkdownFiles().find((file) => file.path.toLowerCase() === lower) ?? null
    );
  }

  private availablePath(folder: string, base: string, current: TFile): string {
    let result = `${folder}/${base}.md`;
    let occupied = this.occupant(result);
    for (let counter = 1; occupied && occupied !== current; counter++) {
      result = `${folder}/${base} (${counter}).md`;
      occupied = this.occupant(result);
    }
    return result;
  }

  private fragmentFrom(file: TFile, matter: ParsedMetadata): Fragment {
    const previous = this.fragments.get(file.path);
    const collection = file.parent?.path.slice(this.folder().length).replace(/^\//, "") ?? "";
    // A blank or whitespace-only frontmatter title is not a usable name, so it
    // falls back to the file name exactly like a missing title does. Non-blank
    // titles are kept verbatim, including any surrounding spaces.
    const title = matter.title?.trim() ? matter.title : file.basename;
    return {
      path: file.path,
      title,
      collection,
      tags: matter.tags,
      unreadableTags: matter.unreadableTags,
      starred: matter.starred,
      language: matter.language,
      modified: this.edited.get(file.path) ?? file.stat.mtime,
      preview: previous?.preview ?? "",
      searchText:
        `${title} ${collection} ${matter.tags.join(" ")} ${this.bodyIndex.get(file.path) ?? ""}`.toLowerCase(),
    };
  }

  private async indexBody(file: TFile): Promise<void> {
    const path = file.path;
    const stamp = file.stat.mtime;
    // The body only changes when the file changes; restore the derived fields
    // from the cache instead of reading and parsing the same text again.
    if (this.bodyIndex.has(path) && this.bodyStamps.get(path) === stamp) {
      const item = this.fragments.get(path);
      if (!item) return;
      const body = this.bodyIndex.get(path) ?? "";
      item.preview = plainPreview(body, item.language);
      item.searchText =
        `${item.title} ${item.collection} ${item.tags.join(" ")} ${body}`.toLowerCase();
      return;
    }
    const sequence = (this.reads.get(path) ?? 0) + 1;
    this.reads.set(path, sequence);
    this.reading.add(path);
    await (async () => {
      const result = await Effect.runPromise(
        Effect.result(
          Effect.tryPromise({
            try: async () => {
              const body = bodyOf(await this.app.vault.cachedRead(file));
              // Reads for one path can finish out of order. Only the newest read may
              // replace the preview and the body search index.
              if (this.reads.get(path) !== sequence) return;
              const item = this.fragments.get(path);
              if (!item) return;
              this.bodyIndex.set(file.path, body);
              this.bodyStamps.set(file.path, stamp);
              this.failedIndex.delete(path);
              this.retryCounts.delete(path);
              item.preview = plainPreview(body, item.language);
              item.searchText =
                `${item.title} ${item.collection} ${item.tags.join(" ")} ${body}`.toLowerCase();
            },
            catch: (error) => error,
          }),
        ),
      );
      if (Result.isSuccess(result)) return;
      // A file may disappear while the background index is reading it, or a
      // transient failure leaves the preview empty. Retry a bounded number of
      // times, then stop: a permanently unreadable file must not schedule reads
      // for the rest of the session.
      const attempts = (this.retryCounts.get(path) ?? 0) + 1;
      if (attempts > 3) {
        this.failedIndex.add(path);
        return;
      }
      this.retryCounts.set(path, attempts);
      if (this.retryTimers.has(path)) return;
      this.retryTimers.add(path);
      window.setTimeout(() => {
        this.retryTimers.delete(path);
        void this.indexBody(file);
      }, 1_000);
    })().finally(() => {
      this.reading.delete(path);
    });
  }

  // Follow recorded moves to the file that exists now, with a visited set so a
  // malformed pair can never loop.
  private resolvePath(path: string): string {
    let current = path;
    const seen = new Set<string>();
    while (!seen.has(current)) {
      seen.add(current);
      const next = this.relocations.get(current);
      if (!next) return current;
      current = next;
    }
    return current;
  }

  private liveFile(file: TFile): Result.Result<TFile, Error> {
    return this.app.vault.getAbstractFileByPath(file.path) === file && this.contains(file.path)
      ? Result.succeed(file)
      : Result.fail(new Error("Snippet is no longer available."));
  }

  private file(path: string): Result.Result<TFile, Error> {
    const file = this.app.vault.getAbstractFileByPath(this.resolvePath(path));
    return file instanceof TFile && this.contains(file.path)
      ? Result.succeed(file)
      : Result.fail(new Error("Snippet is no longer available."));
  }

  private async ensureFolder(path: string): Promise<void> {
    const parts = await toPromise(validateSegments(path.split("/")));
    for (let count = 1; count <= parts.length; count++) {
      const part = parts.slice(0, count).join("/");
      if (!this.app.vault.getAbstractFileByPath(part)) {
        await run(() => this.app.vault.createFolder(part));
        this.collectionsCache = null;
        this.folderExistsCache = null;
      }
    }
  }

  private async queue(path: string, operation: () => Promise<void>): Promise<void> {
    // A draft addressed to a note's old path writes to the file that exists
    // now: queue it behind the writes already addressed to that file.
    const key = this.resolvePath(path);
    const previous = this.pending.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(operation);
    this.pending.set(key, current);
    await current.finally(() => {
      if (this.pending.get(key) === current) this.pending.delete(key);
    });
  }

  private emit(): void {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
}
