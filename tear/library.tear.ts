/**
 * The real FragmentLibrary on the in-memory vault from the unit tests, driven
 * through overlapping creates, renames, moves and trashes, two at a time. tear
 * picks the actions and their order, shrinks a failure to the fewest steps and
 * prints a replay token.
 *
 * At quiet, `check` holds two guarantees from canon/architecture/vault-persistence.md:
 * - the library lists exactly the notes in its folder, no more and no fewer;
 * - no two notes in a folder share a name, comparing without regard to case
 *   (a rename or move that would duplicate one takes a suffix instead).
 *
 * Known bug: a create and a rename that overlap can both take one name in
 * different case ("Alpha.md" and "alpha.md"), because each checks the names
 * taken before the other has written. Run sequentially, the check never fails.
 * Until it is fixed, a duplicate from overlapping actions ends the trial as
 * known-bug:case-duplicate-from-overlapping-writes; one from a single action
 * still fails.
 *
 *   pnpm run test:tear      # random actions for TEAR_TIME (10s unless set)
 */
import { assert, type Choice, choice, expect, host, knownBug, test } from "@anomaly/tear/mbt";
import { Match } from "effect";
import { FragmentLibrary } from "../src/library";
import { createTestVault } from "../tests/vault";

const FOLDER = "Fragments";
const TITLES = ["Alpha", "alpha", "Beta"] as const;
const COLLECTIONS = ["", "Shell"] as const;

type Act =
  | Readonly<{ op: "create"; title: string }>
  | Readonly<{ op: "rename"; path: string; title: string }>
  | Readonly<{ op: "move"; path: string; collection: string }>
  | Readonly<{ op: "trash"; path: string }>;

/** What one action came to: the path it produced, or the refusal's message. */
type Reply = Readonly<{ ok: string }> | Readonly<{ refused: string }>;

/** How many actions the current step sent: more than one means they overlapped. */
interface State {
  step: number;
  sent: number;
}

interface Snap {
  /** The library's notes, by path. */
  readonly notes: readonly string[];
  /** The Markdown files in the library folder, by path. */
  readonly files: readonly string[];
}

const note = (title: string): string =>
  `---\ntitle: ${JSON.stringify(title)}\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nbody\n`;

const settle = (work: Promise<unknown>): Promise<Reply> =>
  work.then(
    (value): Reply => ({ ok: String(value ?? "") }),
    (error: unknown): Reply => ({
      refused: error instanceof Error ? error.message : String(error),
    }),
  );

/**
 * The unit-test vault overwrites a file created or renamed onto a taken path;
 * Obsidian refuses instead. The harness refuses the same way, so a race the
 * library loses shows up as a refusal or a duplicate, never as a lost file.
 */
const openVault = () => {
  const vault = createTestVault();
  const { vault: obsidian, fileManager } = vault.app;
  const create = obsidian.create.bind(obsidian);
  const renameFile = fileManager.renameFile.bind(fileManager);
  const taken = (path: string): Promise<never> | undefined =>
    vault.files.has(path)
      ? Promise.reject(new Error("Destination file already exists!"))
      : undefined;
  obsidian.create = (path, data) => taken(path) ?? create(path, data);
  fileManager.renameFile = (file, next) => taken(next) ?? renameFile(file, next);
  vault.addFile(`${FOLDER}/Alpha.md`, note("Alpha"), 1_000);
  vault.addFile(`${FOLDER}/Shell/Beta.md`, note("Beta"), 2_000);
  return vault;
};

const library = host<
  { vault: ReturnType<typeof createTestVault>; library: FragmentLibrary },
  Act,
  Reply,
  Snap
>({
  open: async () => {
    const vault = openVault();
    const opened = new FragmentLibrary(vault.app, { folder: FOLDER });
    await opened.load();
    return { vault, library: opened };
  },
  act: ({ library: lib }, action) =>
    settle(
      Match.value(action).pipe(
        Match.discriminatorsExhaustive("op")({
          create: ({ title }) => lib.create("", title),
          rename: ({ path, title }) => lib.rename(path, title),
          move: ({ path, collection }) => lib.move(path, collection),
          trash: ({ path }) => lib.trash(path),
        }),
      ),
    ),
  observe: ({ vault, library: lib }) => ({
    notes: lib
      .entries()
      .map((entry) => entry.path)
      .sort(),
    files: [...vault.files.keys()]
      .filter((path) => path.startsWith(`${FOLDER}/`) && path.endsWith(".md"))
      .filter((path) => path !== lib.scratchpadPath())
      .sort(),
  }),
});

export default test<Act, State, { library: typeof library }>({
  id: "library-writes",
  maxSteps: 10,
  concurrency: 2,
  hosts: { library },
  state: () => ({ step: 0, sent: 0 }),
  choices(w): Choice<Act>[] {
    const notes = w.snapshots.library?.notes ?? [];
    return [
      ...TITLES.map((title) => choice<Act>({ op: "create", title })),
      ...notes.flatMap((path) => [
        ...TITLES.map((title) => choice<Act>({ op: "rename", path, title })),
        ...COLLECTIONS.map((collection) => choice<Act>({ op: "move", path, collection })),
        choice<Act>({ op: "trash", path }),
      ]),
    ];
  },
  act(w, action) {
    w.state.sent = w.state.step === w.step ? w.state.sent + 1 : 1;
    w.state.step = w.step;
    w.hosts.library.send(action);
  },
  check(w) {
    const { notes, files } = w.snapshots.library;
    expect(notes, "index-matches-vault").toEqual(files);
    const names = files.map((path) => path.toLowerCase());
    const duplicated = new Set(names).size !== names.length;
    if (duplicated && w.state.step === w.step && w.state.sent > 1)
      knownBug("case-duplicate-from-overlapping-writes");
    assert(
      !duplicated,
      "names-unique-ignoring-case",
      `two notes share a name: ${files.join(", ")}`,
    );
  },
});
