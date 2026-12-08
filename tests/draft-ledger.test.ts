import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  emptyLedger,
  libraryReloaded,
  noteOf,
  openNote,
  reduce,
  saveTarget,
  snapshot,
  type Ledger,
  type LedgerEvent,
  type Origin,
} from "../src/draft-ledger";

interface Token {
  readonly id: number;
}

const file = (id: number): Token => ({ id });
const apply = (events: ReadonlyArray<LedgerEvent<Token>>, start = emptyLedger<Token>()) =>
  events.reduce(reduce, start);
const session = (ledger: Ledger<Token>): number =>
  Option.getOrElse(
    Option.map(ledger.open, (open) => open.session),
    () => -1,
  );

const Open = (path: string, token: Token, title = "t"): LedgerEvent<Token> => ({
  _tag: "Open",
  path,
  file: Option.some(token),
  title,
});
const Renamed = (
  token: Token,
  from: string,
  to: string,
  origin: Origin = "external",
  inside = true,
): LedgerEvent<Token> => ({ _tag: "Renamed", file: token, from, to, inside, origin });
const Arrived = (
  token: Token,
  path: string,
  origin: Origin = "external",
  inside = true,
): LedgerEvent<Token> => ({
  _tag: "Arrived",
  file: token,
  path,
  inside,
  origin,
  title: path,
});
const Deleted = (path: string): LedgerEvent<Token> => ({ _tag: "Deleted", path });

// Opens a note, loads `body` and types `text` after it.
const typed = (ledger: Ledger<Token>, path: string, token: Token, text: string, body = "") => {
  const opened = reduce(ledger, Open(path, token));
  const loaded = reduce(opened, { _tag: "Loaded", session: session(opened), body });
  return reduce(loaded, { _tag: "Edited", session: session(loaded), text: `${body}${text}` });
};

const draftOf = (ledger: Ledger<Token>, token: Token) =>
  Option.getOrUndefined(Option.flatMap(noteOf(ledger, token), (note) => note.draft));
const openFile = (ledger: Ledger<Token>) =>
  Option.getOrUndefined(Option.flatMap(ledger.open, (open) => open.file));

describe("draft ledger: the open note and its draft", () => {
  it("loads, edits and clears the draft once that text is saved", () => {
    const a = file(1);
    let ledger = typed(emptyLedger(), "L/a.md", a, " x", "body");
    expect(draftOf(ledger, a)).toMatchObject({ text: "body x", base: "body", status: "unsaved" });
    expect(Option.getOrUndefined(saveTarget(ledger, a))).toEqual({
      file: a,
      text: "body x",
      base: "body",
    });
    ledger = reduce(ledger, { _tag: "SaveStarted", file: a, text: "body x" });
    expect(draftOf(ledger, a)?.saving).toBe(true);
    ledger = reduce(ledger, { _tag: "Edited", session: session(ledger), text: "body xy" });
    ledger = reduce(ledger, { _tag: "Saved", file: a, text: "body x" });
    expect(draftOf(ledger, a)).toMatchObject({ text: "body xy", base: "body x", saving: false });
    ledger = reduce(ledger, { _tag: "Saved", file: a, text: "body xy" });
    expect(draftOf(ledger, a)).toBeUndefined();
    expect(Option.getOrUndefined(Option.flatMap(openNote(ledger), (note) => note.base))).toBe(
      "body xy",
    );
  });

  it("ignores a read that lands after the first keystroke, and keys from an earlier session", () => {
    const a = file(1);
    const b = file(2);
    let ledger = typed(emptyLedger(), "L/a.md", a, " x");
    const stale = session(ledger);
    ledger = reduce(ledger, { _tag: "Loaded", session: stale, body: "other" });
    expect(draftOf(ledger, a)?.text).toBe(" x");
    ledger = reduce(ledger, Open("L/b.md", b));
    ledger = reduce(ledger, { _tag: "Edited", session: stale, text: "lost?" });
    expect(draftOf(ledger, a)?.text).toBe(" x");
    expect(draftOf(ledger, b)).toBeUndefined();
  });

  it("keeps a failed save for the next try and a conflict until the user discards it", () => {
    const a = file(1);
    let ledger = typed(emptyLedger(), "L/a.md", a, " x");
    ledger = reduce(ledger, { _tag: "SaveFailed", file: a, text: " x", conflict: false });
    expect(draftOf(ledger, a)?.status).toBe("failed");
    expect(Option.isSome(saveTarget(ledger, a))).toBe(true);
    ledger = reduce(ledger, { _tag: "SaveFailed", file: a, text: " x", conflict: true });
    expect(draftOf(ledger, a)?.status).toBe("conflicted");
    expect(Option.isNone(saveTarget(ledger, a))).toBe(true);
    ledger = reduce(ledger, { _tag: "Edited", session: session(ledger), text: " xy" });
    expect(draftOf(ledger, a)?.status).toBe("conflicted");
    ledger = reduce(ledger, { _tag: "Discarded", file: a });
    expect(draftOf(ledger, a)).toBeUndefined();
  });

  it("keeps a left note's draft and forgets a left clean note", () => {
    const a = file(1);
    const b = file(2);
    const c = file(3);
    let ledger = typed(emptyLedger(), "L/a.md", a, " x");
    ledger = reduce(ledger, Open("L/b.md", b));
    ledger = reduce(ledger, Open("L/c.md", c));
    expect(ledger.notes.map((note) => note.file)).toEqual([a, c]);
    ledger = reduce(ledger, Open("L/c.md", c));
    expect(ledger.notes).toHaveLength(2);
    ledger = reduce(ledger, { _tag: "Close" });
    expect(Option.isNone(ledger.open)).toBe(true);
    expect(ledger.notes.map((note) => note.file)).toEqual([a]);
  });

  it("binds a selection made before its file existed when the file appears", () => {
    const a = file(1);
    let ledger = reduce(emptyLedger<Token>(), {
      _tag: "Open",
      path: "L/a.md",
      file: Option.none(),
      title: "a",
    });
    ledger = reduce(ledger, { _tag: "Open", path: "L/a.md", file: Option.none(), title: "a" });
    ledger = reduce(ledger, Arrived(file(9), "L/b.md"));
    expect(openFile(ledger)).toBeUndefined();
    ledger = reduce(ledger, Arrived(a, "L/a.md"));
    expect(openFile(ledger)).toBe(a);
  });
});

describe("draft ledger: renames, creates and deletes (phase 15 findings)", () => {
  it("N1a: a file created at the open note's old path is its own note", () => {
    const alpha = file(1);
    const intruder = file(2);
    let ledger = typed(emptyLedger(), "L/a.md", alpha, " X");
    ledger = reduce(ledger, { _tag: "SaveStarted", file: alpha, text: " X" });
    ledger = apply([Renamed(alpha, "L/a.md", "L/b.md"), Arrived(intruder, "L/a.md")], ledger);
    ledger = reduce(ledger, { _tag: "Edited", session: session(ledger), text: " X more" });
    expect(openFile(ledger)).toBe(alpha);
    expect(Option.getOrUndefined(Option.map(ledger.open, (open) => open.path))).toBe("L/b.md");
    expect(draftOf(ledger, alpha)?.text).toBe(" X more");
    expect(Option.isNone(noteOf(ledger, intruder))).toBe(true);
    expect(Option.getOrUndefined(saveTarget(ledger, alpha))?.file).toBe(alpha);
  });

  it("N1b: a chain back to the old path, then a file at the middle path", () => {
    const alpha = file(1);
    const intruder = file(2);
    let ledger = typed(emptyLedger(), "L/a.md", alpha, " X");
    ledger = apply(
      [
        Renamed(alpha, "L/a.md", "L/b.md"),
        Renamed(alpha, "L/b.md", "L/a.md"),
        Arrived(intruder, "L/b.md"),
      ],
      ledger,
    );
    ledger = reduce(ledger, { _tag: "Edited", session: session(ledger), text: " X more" });
    expect(openFile(ledger)).toBe(alpha);
    expect(noteOf(ledger, alpha).pipe(Option.map((note) => note.path))).toEqual(
      Option.some("L/a.md"),
    );
    expect(draftOf(ledger, alpha)?.text).toBe(" X more");
  });

  it("N2: rename then delete keeps the draft at the path it was deleted from", () => {
    const alpha = file(1);
    const newA = file(2);
    const newB = file(3);
    let ledger = typed(emptyLedger(), "L/a.md", alpha, " kept");
    ledger = reduce(ledger, { _tag: "SaveStarted", file: alpha, text: " kept" });
    ledger = apply([Renamed(alpha, "L/a.md", "L/b.md"), Deleted("L/b.md")], ledger);
    ledger = reduce(ledger, { _tag: "SaveFailed", file: alpha, text: " kept", conflict: false });
    expect(Option.isNone(ledger.open)).toBe(true);
    expect(ledger.recovery).toMatchObject([
      { path: "L/b.md", text: " kept", reason: "deleted", claimable: true },
    ]);
    ledger = reduce(ledger, Arrived(newA, "L/a.md"));
    expect(Option.isNone(noteOf(ledger, newA))).toBe(true);
    expect(ledger.recovery).toHaveLength(1);
    ledger = reduce(ledger, Arrived(newB, "L/b.md"));
    expect(draftOf(ledger, newB)).toMatchObject({ text: " kept", status: "conflicted" });
    expect(ledger.recovery).toEqual([]);
  });

  it("N3: a conflicted note renamed onto a kept draft's path keeps its own draft", () => {
    const n1 = file(1);
    const n2 = file(2);
    const newcomer = file(3);
    let ledger = typed(emptyLedger(), "L/n1.md", n1, " d1");
    ledger = reduce(ledger, Deleted("L/n1.md"));
    ledger = typed(ledger, "L/n2.md", n2, " local");
    ledger = reduce(ledger, { _tag: "SaveFailed", file: n2, text: " local", conflict: true });
    ledger = reduce(ledger, { _tag: "Close" });
    ledger = reduce(ledger, Renamed(n2, "L/n2.md", "L/n1.md"));
    expect(draftOf(ledger, n2)).toMatchObject({ text: " local", status: "conflicted" });
    expect(ledger.recovery).toMatchObject([{ path: "L/n1.md", text: " d1", claimable: false }]);
    // Neither the old path nor the kept draft's path hands a draft to a newcomer.
    ledger = apply([Arrived(newcomer, "L/n2.md")], ledger);
    expect(Option.isNone(noteOf(ledger, newcomer))).toBe(true);
  });

  it("N3: the open conflicted note renamed onto a kept path keeps its draft and the editor", () => {
    const pee = file(1);
    const alpha = file(2);
    let ledger = typed(emptyLedger(), "L/p.md", pee, " keepme");
    ledger = reduce(ledger, Deleted("L/p.md"));
    ledger = typed(ledger, "L/a.md", alpha, " local");
    ledger = reduce(ledger, { _tag: "SaveFailed", file: alpha, text: " local", conflict: true });
    ledger = reduce(ledger, Renamed(alpha, "L/a.md", "L/p.md"));
    expect(openFile(ledger)).toBe(alpha);
    expect(draftOf(ledger, alpha)?.text).toBe(" local");
    expect(ledger.recovery.map((kept) => kept.text)).toEqual([" keepme"]);
  });

  it("an open clean note renamed onto a kept path from outside takes it as a conflict", () => {
    const pee = file(1);
    const other = file(2);
    let ledger = typed(emptyLedger(), "L/p.md", pee, " keepme");
    ledger = reduce(ledger, Deleted("L/p.md"));
    ledger = reduce(ledger, Open("L/o.md", other));
    ledger = reduce(ledger, Renamed(other, "L/o.md", "L/p.md"));
    expect(draftOf(ledger, other)).toMatchObject({ text: " keepme", status: "conflicted" });
    expect(ledger.recovery).toEqual([]);
  });

  it("N4: a failed draft of a note moved out of the library goes to recovery and returns with it", () => {
    const alpha = file(1);
    const pee = file(2);
    let ledger = typed(emptyLedger(), "L/a.md", alpha, " unsaved");
    ledger = reduce(ledger, { _tag: "SaveFailed", file: alpha, text: " unsaved", conflict: false });
    ledger = reduce(ledger, Open("L/p.md", pee));
    ledger = reduce(ledger, Renamed(alpha, "L/a.md", "Out/a.md", "external", false));
    expect(ledger.recovery).toMatchObject([
      { path: "L/a.md", text: " unsaved", reason: "moved-out", claimable: false },
    ]);
    // Moved out is not deleted: a newcomer at the old path does not take it.
    ledger = reduce(ledger, Arrived(file(3), "L/a.md"));
    expect(ledger.recovery).toHaveLength(1);
    ledger = reduce(ledger, Renamed(alpha, "Out/a.md", "L/back.md"));
    expect(draftOf(ledger, alpha)).toMatchObject({ text: " unsaved", status: "failed" });
    expect(ledger.recovery).toEqual([]);
  });

  it("N4: moving the open note out of the library is a removal", () => {
    const alpha = file(1);
    let ledger = typed(emptyLedger(), "L/a.md", alpha, " x");
    ledger = reduce(ledger, Renamed(alpha, "L/a.md", "Out/a.md", "external", false));
    expect(Option.isNone(ledger.open)).toBe(true);
    expect(ledger.recovery).toMatchObject([{ reason: "moved-out", text: " x" }]);
  });

  it("N5: a re-creation at a kept draft's path takes it out of recovery at once", () => {
    const n1 = file(1);
    const reborn = file(2);
    let ledger = typed(emptyLedger(), "L/n1.md", n1, " d1");
    ledger = apply([Deleted("L/n1.md"), Open("L/x.md", file(5))], ledger);
    ledger = reduce(ledger, Arrived(reborn, "L/n1.md"));
    expect(ledger.recovery).toEqual([]);
    expect(draftOf(ledger, reborn)).toMatchObject({ text: " d1", status: "conflicted" });
  });

  it("a note Fragments puts at a kept draft's path opens as it is", () => {
    const n1 = file(1);
    const created = file(2);
    let ledger = typed(emptyLedger(), "L/n1.md", n1, " d1");
    ledger = apply([Deleted("L/n1.md"), Arrived(created, "L/n1.md", "local")], ledger);
    expect(Option.isNone(noteOf(ledger, created))).toBe(true);
    expect(ledger.recovery).toMatchObject([{ text: " d1", claimable: false }]);
    // Nothing later claims it either.
    ledger = apply([Deleted("L/n1.md"), Arrived(file(3), "L/n1.md")], ledger);
    expect(ledger.recovery).toMatchObject([{ text: " d1", claimable: false }]);
  });

  it("a local rename onto a kept path releases it; a repeated event changes nothing", () => {
    const n1 = file(1);
    const alpha = file(2);
    let ledger = typed(emptyLedger(), "L/n1.md", n1, " d1");
    ledger = apply(
      [
        Deleted("L/n1.md"),
        Open("L/a.md", alpha),
        Renamed(alpha, "L/a.md", "L/n1.md", "local"),
        Renamed(alpha, "L/a.md", "L/n1.md"),
        Arrived(alpha, "L/n1.md"),
      ],
      ledger,
    );
    expect(draftOf(ledger, alpha)).toBeUndefined();
    expect(ledger.recovery).toMatchObject([{ claimable: false }]);
  });

  it("follows a folder rename, and removes every note under a deleted folder", () => {
    const a = file(1);
    const b = file(2);
    let ledger = typed(emptyLedger(), "L/s/a.md", a, " a");
    ledger = typed(ledger, "L/s/b.md", b, " b");
    ledger = reduce(ledger, { _tag: "FolderRenamed", from: "L/s", to: "L/t", inside: true });
    expect(ledger.notes.map((note) => note.path)).toEqual(["L/t/a.md", "L/t/b.md"]);
    expect(Option.getOrUndefined(Option.map(ledger.open, (open) => open.path))).toBe("L/t/b.md");
    ledger = reduce(ledger, Renamed(b, "L/s/b.md", "L/t/b.md"));
    expect(ledger.notes).toHaveLength(2);
    ledger = reduce(ledger, Deleted("L/t"));
    expect(ledger.notes).toEqual([]);
    expect(ledger.recovery.map((kept) => [kept.path, kept.text])).toEqual([
      ["L/t/a.md", " a"],
      ["L/t/b.md", " b"],
    ]);
  });

  it("removes notes a folder move or a library change takes out of the library", () => {
    const a = file(1);
    let ledger = typed(emptyLedger(), "L/s/a.md", a, " a");
    ledger = reduce(ledger, { _tag: "FolderRenamed", from: "L/s", to: "Out/s", inside: false });
    expect(ledger.recovery).toMatchObject([{ path: "L/s/a.md", reason: "moved-out" }]);
    const b = file(2);
    ledger = typed(ledger, "L/b.md", b, " b");
    ledger = reduce(ledger, { _tag: "Rescoped", inside: (path) => path.startsWith("M/") });
    expect(ledger.recovery.map((kept) => kept.path)).toEqual(["L/s/a.md", "L/b.md"]);
  });

  it("moves an unbound selection with its folder", () => {
    let ledger = reduce(emptyLedger<Token>(), {
      _tag: "Open",
      path: "L/s/a.md",
      file: Option.none(),
      title: "a",
    });
    ledger = reduce(ledger, { _tag: "FolderRenamed", from: "L/s", to: "L/t", inside: true });
    expect(Option.getOrUndefined(Option.map(ledger.open, (open) => open.path))).toBe("L/t/a.md");
  });

  it("a library reload claims a kept draft for a note created at its path while the folder pointed elsewhere", () => {
    const x = file(1);
    const intruder = file(2);
    const inL = (path: string) => path.startsWith("L/");
    let ledger = typed(emptyLedger(), "L/x.md", x, " kr", "ex body\n");
    ledger = reduce(ledger, Deleted("L/x.md"));
    expect(ledger.recovery).toMatchObject([{ path: "L/x.md", claimable: true }]);
    // The folder points elsewhere; a file is created at the kept path, outside it.
    ledger = apply(
      libraryReloaded((path) => path.startsWith("M/"), []),
      ledger,
    );
    ledger = reduce(ledger, Arrived(intruder, "L/x.md", "external", false));
    expect(ledger.recovery).toMatchObject([{ path: "L/x.md", claimable: true }]);
    // Back to the folder: the note at that path claims the draft at once.
    ledger = apply(
      libraryReloaded(inL, [{ file: intruder, path: "L/x.md", title: "x", origin: "external" }]),
      ledger,
    );
    expect(ledger.recovery).toEqual([]);
    expect(draftOf(ledger, intruder)).toMatchObject({ text: "ex body\n kr", status: "conflicted" });
    // A later change of that note claims nothing more.
    expect(reduce(ledger, Arrived(intruder, "L/x.md"))).toBe(ledger);
  });

  it("a library reload returns a moved-out draft to its note when the folder holds it again", () => {
    const a = file(1);
    let ledger = typed(emptyLedger(), "L/a.md", a, " a");
    ledger = apply(
      libraryReloaded((path) => path.startsWith("M/"), []),
      ledger,
    );
    expect(ledger.recovery).toMatchObject([{ reason: "moved-out", text: " a" }]);
    ledger = apply(
      libraryReloaded(
        (path) => path.startsWith("L/"),
        [{ file: a, path: "L/a.md", title: "a", origin: "external" }],
      ),
      ledger,
    );
    expect(ledger.recovery).toEqual([]);
    expect(draftOf(ledger, a)).toMatchObject({ text: " a", status: "unsaved" });
  });

  it("names a recovered draft by its note's last title, and dismisses one draft", () => {
    const a = file(1);
    let ledger = typed(emptyLedger(), "L/a.md", a, " x");
    ledger = reduce(ledger, { _tag: "Retitled", file: a, title: "Alpha" });
    ledger = reduce(ledger, Renamed(a, "L/a.md", "L/b.md"));
    ledger = reduce(ledger, Deleted("L/b.md"));
    expect(ledger.recovery[0]?.title).toBe("Alpha");
    ledger = reduce(ledger, { _tag: "Dismissed", id: ledger.recovery[0]?.id ?? -1 });
    expect(ledger.recovery).toEqual([]);
  });
});

describe("draft ledger: plugin reload", () => {
  it("snapshots unsaved drafts only on request, and restores every draft in recovery", () => {
    const a = file(1);
    const b = file(2);
    let ledger = typed(emptyLedger(), "L/a.md", a, " a");
    ledger = typed(ledger, "L/b.md", b, " b");
    ledger = reduce(ledger, { _tag: "SaveFailed", file: b, text: " b", conflict: true });
    ledger = reduce(ledger, Deleted("L/a.md"));
    const c = file(3);
    ledger = typed(ledger, "L/c.md", c, " c");
    expect(snapshot(ledger, false).map((draft) => draft.text)).toEqual([" b", " a"]);
    const all = snapshot(ledger, true);
    expect(all.map((draft) => draft.text)).toEqual([" b", " c", " a"]);
    let restored = reduce(emptyLedger<Token>(), { _tag: "Restored", drafts: all });
    expect(restored.recovery).toMatchObject([
      { path: "L/b.md", reason: "reloaded", claimable: false },
      { path: "L/c.md" },
      { path: "L/a.md" },
    ]);
    // Never re-attached by path, and dropped once the file holds exactly that text.
    restored = reduce(restored, Arrived(file(4), "L/a.md"));
    expect(restored.recovery).toHaveLength(3);
    restored = reduce(restored, { _tag: "Settled", path: "L/c.md", body: " other" });
    expect(restored.recovery).toHaveLength(3);
    restored = reduce(restored, { _tag: "Settled", path: "L/c.md", body: " c" });
    expect(restored.recovery.map((kept) => kept.path)).toEqual(["L/b.md", "L/a.md"]);
  });
});

// A small world that produces the vault events Obsidian would, plus the user's
// keys and the library's saves, checked against the invariants after each step.
interface World {
  readonly files: Map<Token, string>;
  readonly dead: Set<Token>;
  readonly disk: Map<Token, string>;
  readonly typedInto: Map<string, Token>;
  readonly resolved: Set<string>;
  readonly inflight: Array<{ file: Token; text: string }>;
  ledger: Ledger<Token>;
  next: number;
  chars: number;
  /** The library folder: `L/`, or `M/` while it points elsewhere. */
  root: string;
}

const INSIDE = ["L/a.md", "L/b.md", "L/s/c.md", "L/t/c.md"];
const OUTSIDE = ["O/x.md"];
const insideLibrary = (world: World, path: string): boolean => path.startsWith(world.root);

type Action = { readonly name: string; readonly run: (world: World) => LedgerEvent<Token>[] };

const fileAt = (world: World, path: string): Token | undefined =>
  [...world.files].find(([, at]) => at === path)?.[0];

const actions = (world: World): Action[] => {
  const result: Action[] = [];
  const live = [...world.files];
  const free = [...INSIDE, ...OUTSIDE].filter((path) => fileAt(world, path) === undefined);
  for (const [token, path] of live) {
    if (insideLibrary(world, path))
      result.push({ name: `open ${path}`, run: () => [Open(path, token, path)] });
    result.push({
      name: `delete ${path}`,
      run: (w) => {
        w.files.delete(token);
        w.dead.add(token);
        return [Deleted(path)];
      },
    });
    for (const to of free)
      for (const origin of ["external", "local"] as const)
        result.push({
          name: `rename ${path} ${to} ${origin}`,
          run: (w) => {
            w.files.set(token, to);
            return [Renamed(token, path, to, origin, insideLibrary(w, to))];
          },
        });
  }
  // Fragments creates only inside the library; a file appears at a library
  // path from outside while the folder points elsewhere.
  for (const path of free.filter((candidate) => INSIDE.includes(candidate)))
    for (const origin of insideLibrary(world, path)
      ? (["external", "local"] as const)
      : (["external"] as const))
      result.push({
        name: `create ${path} ${origin}`,
        run: (w) => {
          const token = file(w.next++);
          w.files.set(token, path);
          w.disk.set(token, "");
          return [Arrived(token, path, origin, insideLibrary(w, path))];
        },
      });
  if (fileAt(world, "L/t/c.md") === undefined && fileAt(world, "L/s/c.md") !== undefined)
    result.push({
      name: "folder s->t",
      run: (w) => {
        const token = fileAt(w, "L/s/c.md");
        if (token === undefined) return [];
        w.files.set(token, "L/t/c.md");
        // Obsidian announces the folder, then each file under it.
        const inside = insideLibrary(w, "L/t/c.md");
        return [
          { _tag: "FolderRenamed", from: "L/s", to: "L/t", inside },
          Renamed(token, "L/s/c.md", "L/t/c.md", "external", inside),
        ];
      },
    });
  // The library folder setting changes, and the library reloads.
  result.push({
    name: world.root === "L/" ? "library away" : "library back",
    run: (w) => {
      w.root = w.root === "L/" ? "M/" : "L/";
      const held = [...w.files]
        .filter(([, path]) => insideLibrary(w, path))
        .map(([token, path]) => ({ file: token, path, title: path, origin: "external" as const }));
      return libraryReloaded((path) => insideLibrary(w, path), held);
    },
  });
  result.push({
    name: "open unbound",
    run: () => [{ _tag: "Open", path: "L/a.md", file: Option.none(), title: "a" }],
  });
  result.push({ name: "close", run: () => [{ _tag: "Close" }] });
  const opened = Option.getOrUndefined(world.ledger.open);
  const note = Option.getOrUndefined(openNote(world.ledger));
  if (opened && note && Option.isNone(note.draft) && Option.isNone(note.base))
    result.push({
      name: "load",
      run: (w) => [{ _tag: "Loaded", session: opened.session, body: w.disk.get(note.file) ?? "" }],
    });
  if (opened && note && (Option.isSome(note.draft) || Option.isSome(note.base)))
    result.push({
      name: "type",
      run: (w) => {
        const char = String.fromCodePoint(0x4e00 + w.chars++);
        w.typedInto.set(char, note.file);
        const text = Option.match(note.draft, {
          onNone: () => Option.getOrElse(note.base, () => ""),
          onSome: (draft) => draft.text,
        });
        return [{ _tag: "Edited", session: opened.session, text: `${text}${char}` }];
      },
    });
  if (note && Option.isSome(note.draft))
    result.push({
      name: "discard",
      run: (w) => {
        for (const draft of Option.toArray(note.draft))
          for (const char of draft.text) w.resolved.add(char);
        return [{ _tag: "Discarded", file: note.file }];
      },
    });
  for (const tracked of world.ledger.notes)
    Option.match(saveTarget(world.ledger, tracked.file), {
      onNone: () => undefined,
      onSome: (target) =>
        result.push({
          name: "save",
          run: (w) => {
            w.inflight.push({ file: target.file, text: target.text });
            return [{ _tag: "SaveStarted", file: target.file, text: target.text }];
          },
        }),
    });
  world.inflight.forEach((save, index) => {
    for (const outcome of ["ok", "fail", "conflict"] as const)
      result.push({
        name: `complete ${outcome}`,
        run: (w) => {
          w.inflight.splice(index, 1);
          if (outcome === "ok" && !w.dead.has(save.file)) {
            w.disk.set(save.file, save.text);
            for (const char of save.text) w.resolved.add(char);
            return [{ _tag: "Saved", file: save.file, text: save.text }];
          }
          return [
            {
              _tag: "SaveFailed",
              file: save.file,
              text: save.text,
              conflict: outcome === "conflict",
            },
          ];
        },
      });
  });
  const [first] = world.ledger.recovery;
  if (first)
    result.push({
      name: "dismiss",
      run: (w) => {
        for (const char of first.text) w.resolved.add(char);
        return [{ _tag: "Dismissed", id: first.id }];
      },
    });
  return result;
};

const newWorld = (): World => {
  const a = file(1);
  const b = file(2);
  return {
    files: new Map([
      [a, "L/a.md"],
      [b, "L/b.md"],
    ]),
    dead: new Set(),
    disk: new Map([
      [a, ""],
      [b, ""],
    ]),
    typedInto: new Map(),
    resolved: new Set(),
    inflight: [],
    ledger: emptyLedger(),
    next: 3,
    chars: 0,
    root: "L/",
  };
};

const texts = (ledger: Ledger<Token>): string[] => [
  ...ledger.notes.flatMap((note) => Option.toArray(Option.map(note.draft, (draft) => draft.text))),
  ...ledger.recovery.map((kept) => kept.text),
];

// Every invariant from the design, checked after one step.
const check = (world: World, before: Ledger<Token>, event: LedgerEvent<Token>): void => {
  const { ledger } = world;
  // A non-conflicted draft holds only keys typed into its own note.
  for (const note of ledger.notes)
    Option.map(note.draft, (draft) => {
      for (const char of draft.text) {
        const owner = world.typedInto.get(char);
        if (owner === undefined || owner === note.file) continue;
        // Another note's keys only arrive as a conflict, from a deleted note.
        expect(draft.status).toBe("conflicted");
        expect(world.dead.has(owner)).toBe(true);
      }
    });
  // Saves write only a note's own keys into its own file.
  for (const save of world.inflight)
    for (const char of save.text)
      expect([save.file, undefined]).toContain(world.typedInto.get(char));
  // No key is lost: until saved, discarded or dismissed, it is in a draft.
  const kept = texts(ledger).join("");
  for (const [char] of world.typedInto) if (!world.resolved.has(char)) expect(kept).toContain(char);
  // The open editor changes note only when the user opens one.
  const was = Option.getOrUndefined(Option.flatMap(before.open, (open) => open.file));
  const now = Option.getOrUndefined(Option.flatMap(ledger.open, (open) => open.file));
  if (was !== undefined && now !== was && Option.isSome(ledger.open))
    expect(event._tag).toBe("Open");
  // Tracked paths are the files' real paths; claimable drafts sit on empty paths.
  for (const note of ledger.notes) expect(world.files.get(note.file)).toBe(note.path);
  // A reload keeps every draft, in recovery.
  const restored = reduce(emptyLedger<Token>(), {
    _tag: "Restored",
    drafts: snapshot(ledger, true),
  });
  expect(restored.recovery.map((item) => item.text).sort()).toEqual(texts(ledger).sort());
};

const step = (world: World, action: Action): void => {
  for (const event of action.run(world)) {
    const before = world.ledger;
    world.ledger = reduce(world.ledger, event);
    check(world, before, event);
  }
  // Once the vault has announced every change, a kept draft that a note could
  // still claim sits on a path that no file in the library holds.
  for (const entry of world.ledger.recovery.filter((item) => item.claimable))
    if (insideLibrary(world, entry.path)) expect(fileAt(world, entry.path)).toBeUndefined();
};

const clone = (world: World): World => ({
  files: new Map(world.files),
  dead: new Set(world.dead),
  disk: new Map(world.disk),
  typedInto: new Map(world.typedInto),
  resolved: new Set(world.resolved),
  inflight: world.inflight.map((save) => ({ ...save })),
  ledger: world.ledger,
  next: world.next,
  chars: world.chars,
  root: world.root,
});

describe("draft ledger: invariants under generated interleavings", () => {
  const exploreFrom = (prefix: ReadonlyArray<string>): number => {
    const start = newWorld();
    for (const name of prefix) {
      const action = actions(start).find((candidate) => candidate.name === name);
      expect(action?.name).toBe(name);
      if (action) step(start, action);
    }
    let count = 0;
    const explore = (world: World, depth: number): void => {
      if (depth === 0) return;
      const available = actions(world);
      for (let index = 0; index < available.length; index++) {
        const next = clone(world);
        const action = actions(next)[index];
        if (!action) continue;
        step(next, action);
        count++;
        explore(next, depth - 1);
      }
    };
    explore(start, 3);
    return count;
  };

  it("hold for every sequence of three steps after opening, loading and typing", () => {
    expect(exploreFrom(["open L/a.md", "load", "type"])).toBeGreaterThan(10_000);
  });

  it("hold for every sequence of three steps after a typed note is deleted", () => {
    // Reaches a library change around a file created at the kept draft's path.
    expect(exploreFrom(["open L/a.md", "load", "type", "delete L/a.md"])).toBeGreaterThan(5_000);
  });

  it("hold for long random sequences", () => {
    let seed = 0x2f6b;
    const random = (limit: number): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed % limit;
    };
    for (let run = 0; run < 400; run++) {
      const world = newWorld();
      for (let index = 0; index < 60; index++) {
        const available = actions(world);
        // Favour typing and saving so drafts and saves overlap the vault events.
        const preferred = available.filter((action) =>
          ["type", "load", "save", "open L/a.md"].includes(action.name),
        );
        const pool = random(3) === 0 && preferred.length ? preferred : available;
        const action = pool[random(pool.length)];
        if (action) step(world, action);
      }
    }
  });
});
