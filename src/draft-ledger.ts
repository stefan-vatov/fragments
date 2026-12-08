import { Match, Option } from "effect";

/**
 * The draft ledger: the one record of which note owns which draft, and which
 * note is open. A note is identified by its file token (Obsidian keeps one
 * `TFile` per file through renames and moves, and makes a new one for a
 * create), compared with `===`; its path is only data that events update. No
 * event can move a draft or the open editor to a different token by path.
 */

/** `local` when Fragments itself created, renamed or moved the file. */
export type Origin = "external" | "local";

/** An unsaved draft retries; a failed save retries with backoff; a conflict waits for the user. */
export type DraftStatus = "unsaved" | "failed" | "conflicted";

export interface Draft {
  readonly text: string;
  /** The file body the draft was based on; a save expects to find it. */
  readonly base: string;
  readonly status: DraftStatus;
  readonly saving: boolean;
}

export interface Note<F> {
  readonly file: F;
  readonly path: string;
  readonly title: string;
  /** The body last read or written for the open session. */
  readonly base: Option.Option<string>;
  readonly draft: Option.Option<Draft>;
}

/** Why a draft is in the recovery block. */
export type KeptReason = "deleted" | "moved-out" | "reloaded";

export interface Kept<F> {
  readonly id: number;
  readonly path: string;
  readonly title: string;
  readonly text: string;
  readonly base: string;
  readonly status: DraftStatus;
  readonly reason: KeptReason;
  /** A note that appears at `path` from outside Fragments takes this draft as a conflict. */
  readonly claimable: boolean;
  /** The note itself, when it lives on outside the library. */
  readonly note: Option.Option<F>;
}

export interface Opened<F> {
  readonly session: number;
  readonly path: string;
  /** None while no file exists at the selected path. */
  readonly file: Option.Option<F>;
}

export interface Ledger<F> {
  readonly notes: ReadonlyArray<Note<F>>;
  readonly open: Option.Option<Opened<F>>;
  readonly recovery: ReadonlyArray<Kept<F>>;
  readonly counter: number;
}

/** A draft as written to plugin data, without identity: it returns in recovery. */
export interface PersistedDraft {
  readonly path: string;
  readonly title: string;
  readonly text: string;
}

export type LedgerEvent<F> =
  | {
      readonly _tag: "Open";
      readonly path: string;
      readonly file: Option.Option<F>;
      readonly title: string;
    }
  | { readonly _tag: "Close" }
  | { readonly _tag: "Loaded"; readonly session: number; readonly body: string }
  | { readonly _tag: "Edited"; readonly session: number; readonly text: string }
  | { readonly _tag: "SaveStarted"; readonly file: F; readonly text: string }
  | { readonly _tag: "Saved"; readonly file: F; readonly text: string }
  | {
      readonly _tag: "SaveFailed";
      readonly file: F;
      readonly text: string;
      readonly conflict: boolean;
    }
  | { readonly _tag: "Discarded"; readonly file: F }
  | {
      readonly _tag: "Renamed";
      readonly file: F;
      readonly from: string;
      readonly to: string;
      readonly inside: boolean;
      readonly origin: Origin;
    }
  | {
      readonly _tag: "FolderRenamed";
      readonly from: string;
      readonly to: string;
      readonly inside: boolean;
    }
  | {
      readonly _tag: "Arrived";
      readonly file: F;
      readonly path: string;
      readonly inside: boolean;
      readonly origin: Origin;
      readonly title: string;
    }
  | { readonly _tag: "Deleted"; readonly path: string }
  | { readonly _tag: "Rescoped"; readonly inside: (path: string) => boolean }
  | { readonly _tag: "Retitled"; readonly file: F; readonly title: string }
  | { readonly _tag: "Dismissed"; readonly id: number }
  | { readonly _tag: "Restored"; readonly drafts: ReadonlyArray<PersistedDraft> }
  | { readonly _tag: "Settled"; readonly path: string; readonly body: string };

/** A note file the library holds after it reloads its folder. */
export interface PresentNote<F> {
  readonly file: F;
  readonly path: string;
  readonly title: string;
  readonly origin: Origin;
}

/**
 * The events for a library that reloaded its folder: notes outside it leave,
 * then every note inside it is seen. A note the reload brings into the library
 * (a file created at a deleted note's path while the folder pointed elsewhere,
 * or a note that moved out and is back inside) arrives at once, as it would
 * through a create or a move.
 */
export const libraryReloaded = <F>(
  inside: (path: string) => boolean,
  present: ReadonlyArray<PresentNote<F>>,
): LedgerEvent<F>[] => [
  { _tag: "Rescoped", inside },
  ...present.map((note): LedgerEvent<F> => ({
    _tag: "Arrived",
    file: note.file,
    path: note.path,
    inside: true,
    origin: note.origin,
    title: note.title,
  })),
];

export const emptyLedger = <F>(): Ledger<F> => ({
  notes: [],
  open: Option.none(),
  recovery: [],
  counter: 0,
});

const within = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

const nameOf = (path: string): string => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

export const noteOf = <F>(ledger: Ledger<F>, file: F): Option.Option<Note<F>> =>
  Option.fromUndefinedOr(ledger.notes.find((note) => note.file === file));

/** The open note, once its file is known. */
export const openNote = <F>(ledger: Ledger<F>): Option.Option<Note<F>> =>
  Option.flatMap(ledger.open, (open) => Option.flatMap(open.file, (file) => noteOf(ledger, file)));

/**
 * What to write for a note: its own draft, to its own file. A conflicted
 * draft is not written until the user chooses a version.
 */
export const saveTarget = <F>(
  ledger: Ledger<F>,
  file: F,
): Option.Option<{ readonly file: F; readonly text: string; readonly base: string }> =>
  Option.flatMap(noteOf(ledger, file), (note) =>
    Option.flatMap(note.draft, (draft) =>
      draft.status === "conflicted"
        ? Option.none()
        : Option.some({ file, text: draft.text, base: draft.base }),
    ),
  );

/**
 * The drafts to keep across a plugin reload. `all` adds drafts that are only
 * waiting for their next save (written at unload, not on every keystroke).
 */
export const snapshot = <F>(ledger: Ledger<F>, all: boolean): PersistedDraft[] => [
  ...ledger.notes.flatMap((note) =>
    Option.match(note.draft, {
      onNone: () => [],
      onSome: (draft) =>
        all || draft.status !== "unsaved"
          ? [{ path: note.path, title: note.title, text: draft.text }]
          : [],
    }),
  ),
  ...ledger.recovery.map((kept) => ({ path: kept.path, title: kept.title, text: kept.text })),
];

const replaceNote = <F>(ledger: Ledger<F>, file: F, next: Note<F>): Ledger<F> => ({
  ...ledger,
  notes: ledger.notes.map((note) => (note.file === file ? next : note)),
});

const updateNote = <F>(ledger: Ledger<F>, file: F, update: (note: Note<F>) => Note<F>): Ledger<F> =>
  Option.match(noteOf(ledger, file), {
    onNone: () => ledger,
    onSome: (note) => replaceNote(ledger, file, update(note)),
  });

const isOpen = <F>(ledger: Ledger<F>, file: F): boolean =>
  Option.exists(ledger.open, (open) => Option.exists(open.file, (current) => current === file));

// A note leaves the library: its draft goes to the recovery block, and the
// editor lets go of it.
const removeNote = <F>(ledger: Ledger<F>, note: Note<F>, reason: KeptReason): Ledger<F> => {
  const notes = ledger.notes.filter((entry) => entry.file !== note.file);
  const open = isOpen(ledger, note.file) ? Option.none<Opened<F>>() : ledger.open;
  return Option.match(note.draft, {
    onNone: () => ({ ...ledger, notes, open }),
    onSome: (draft) => ({
      ...ledger,
      notes,
      open,
      counter: ledger.counter + 1,
      recovery: [
        ...ledger.recovery,
        {
          id: ledger.counter + 1,
          path: note.path,
          title: note.title,
          text: draft.text,
          base: draft.base,
          status: draft.status,
          reason,
          claimable: reason === "deleted",
          note: reason === "moved-out" ? Option.some(note.file) : Option.none(),
        },
      ],
    }),
  });
};

// A note now stands at `path`. A draft kept there for a deleted note returns
// as this note's conflict when the note came from outside Fragments and has no
// draft of its own; otherwise the kept draft stays in recovery and no later
// note claims it.
const settleClaims = <F>(ledger: Ledger<F>, file: F, path: string, origin: Origin): Ledger<F> => {
  const claims = ledger.recovery.filter((kept) => kept.claimable && kept.path === path);
  const [first] = claims;
  if (first === undefined) return ledger;
  const note = noteOf(ledger, file);
  const takes =
    origin === "external" && Option.exists(note, (current) => Option.isNone(current.draft));
  const recovery = ledger.recovery.flatMap((kept) => {
    if (!kept.claimable || kept.path !== path) return [kept];
    return takes && kept.id === first.id ? [] : [{ ...kept, claimable: false }];
  });
  const released = { ...ledger, recovery };
  if (!takes) return released;
  return updateNote(released, file, (current) => ({
    ...current,
    draft: Option.some({ text: first.text, base: first.base, status: "conflicted", saving: false }),
  }));
};

const moveNote = <F>(ledger: Ledger<F>, note: Note<F>, to: string, origin: Origin): Ledger<F> => {
  const moved = replaceNote(ledger, note.file, { ...note, path: to });
  const open = Option.map(moved.open, (current) =>
    Option.exists(current.file, (file) => file === note.file) ? { ...current, path: to } : current,
  );
  return settleClaims({ ...moved, open }, note.file, to, origin);
};

// A file the ledger does not track appears inside the library.
const arrive = <F>(
  ledger: Ledger<F>,
  file: F,
  path: string,
  origin: Origin,
  title: string,
): Ledger<F> => {
  const fresh: Note<F> = { file, path, title, base: Option.none(), draft: Option.none() };
  const returning = ledger.recovery.find(
    (kept) => kept.reason === "moved-out" && Option.exists(kept.note, (note) => note === file),
  );
  const unbound = Option.exists(
    ledger.open,
    (open) => Option.isNone(open.file) && open.path === path,
  );
  const open = unbound
    ? Option.map(ledger.open, (current) => ({ ...current, file: Option.some(file) }))
    : ledger.open;
  if (returning !== undefined) {
    const draft: Draft = {
      text: returning.text,
      base: returning.base,
      status: returning.status,
      saving: false,
    };
    return settleClaims(
      {
        ...ledger,
        open,
        notes: [...ledger.notes, { ...fresh, title: returning.title, draft: Option.some(draft) }],
        recovery: ledger.recovery.filter((kept) => kept.id !== returning.id),
      },
      file,
      path,
      origin,
    );
  }
  const claimed = ledger.recovery.some((kept) => kept.claimable && kept.path === path);
  if (!claimed && !unbound) return ledger;
  return settleClaims({ ...ledger, open, notes: [...ledger.notes, fresh] }, file, path, origin);
};

const relocate = <F>(
  ledger: Ledger<F>,
  file: F,
  to: string,
  inside: boolean,
  origin: Origin,
  title: string,
): Ledger<F> =>
  Option.match(noteOf(ledger, file), {
    onNone: () => (inside ? arrive(ledger, file, to, origin, title) : ledger),
    onSome: (note) => {
      if (!inside) return removeNote(ledger, note, "moved-out");
      return note.path === to
        ? settleClaims(ledger, file, to, origin)
        : moveNote(ledger, note, to, origin);
    },
  });

// The open session ends: a note with no draft no longer needs tracking.
const leave = <F>(ledger: Ledger<F>): Ledger<F> =>
  Option.match(openNote(ledger), {
    onNone: () => ledger,
    onSome: (note) =>
      Option.isNone(note.draft)
        ? { ...ledger, notes: ledger.notes.filter((entry) => entry.file !== note.file) }
        : replaceNote(ledger, note.file, { ...note, base: Option.none() }),
  });

const open = <F>(
  ledger: Ledger<F>,
  path: string,
  file: Option.Option<F>,
  title: string,
): Ledger<F> => {
  const same = Option.exists(ledger.open, (current) =>
    Option.isSome(file)
      ? Option.exists(current.file, (known) => known === file.value)
      : Option.isNone(current.file) && current.path === path,
  );
  if (same) return ledger;
  const left = leave(ledger);
  const session = left.counter + 1;
  const opened: Ledger<F> = {
    ...left,
    counter: session,
    open: Option.some({ session, path, file }),
  };
  return Option.match(file, {
    onNone: () => opened,
    onSome: (token) =>
      Option.isSome(noteOf(opened, token))
        ? opened
        : {
            ...opened,
            notes: [
              ...opened.notes,
              { file: token, path, title, base: Option.none(), draft: Option.none() },
            ],
          },
  });
};

const edited = <F>(ledger: Ledger<F>, session: number, text: string): Ledger<F> => {
  if (!Option.exists(ledger.open, (current) => current.session === session)) return ledger;
  return Option.match(openNote(ledger), {
    onNone: () => ledger,
    onSome: (note) => {
      const base = Option.match(note.draft, {
        onNone: () => note.base,
        onSome: (draft) => Option.some(draft.base),
      });
      // Typing is only possible once the note has loaded.
      if (Option.isNone(base)) return ledger;
      const previous = Option.getOrUndefined(note.draft);
      const draft: Draft = {
        text,
        base: base.value,
        status: previous?.status === "conflicted" ? "conflicted" : "unsaved",
        saving: previous?.saving ?? false,
      };
      return replaceNote(ledger, note.file, { ...note, draft: Option.some(draft) });
    },
  });
};

const loaded = <F>(ledger: Ledger<F>, session: number, body: string): Ledger<F> => {
  if (!Option.exists(ledger.open, (current) => current.session === session)) return ledger;
  return Option.match(openNote(ledger), {
    onNone: () => ledger,
    onSome: (note) =>
      Option.isSome(note.draft)
        ? ledger
        : replaceNote(ledger, note.file, { ...note, base: Option.some(body) }),
  });
};

const saved = <F>(ledger: Ledger<F>, file: F, text: string): Ledger<F> =>
  updateNote(ledger, file, (note) => ({
    ...note,
    base: Option.some(text),
    draft: Option.flatMap(note.draft, (draft) =>
      draft.text === text
        ? Option.none()
        : Option.some({
            ...draft,
            base: text,
            saving: false,
            status: draft.status === "failed" ? "unsaved" : draft.status,
          }),
    ),
  }));

const saveFailed = <F>(ledger: Ledger<F>, file: F, conflict: boolean): Ledger<F> =>
  updateNote(ledger, file, (note) => ({
    ...note,
    draft: Option.map(note.draft, (draft) => ({
      ...draft,
      saving: false,
      status: conflict || draft.status === "conflicted" ? "conflicted" : "failed",
    })),
  }));

const removeWhere = <F>(
  ledger: Ledger<F>,
  test: (note: Note<F>) => boolean,
  reason: KeptReason,
): Ledger<F> =>
  ledger.notes.filter(test).reduce((current, note) => removeNote(current, note, reason), ledger);

const folderRenamed = <F>(
  ledger: Ledger<F>,
  from: string,
  to: string,
  inside: boolean,
): Ledger<F> => {
  const moved = ledger.notes.filter((note) => within(note.path, from));
  const rekeyed = moved.reduce(
    (current, note) =>
      relocate(
        current,
        note.file,
        `${to}${note.path.slice(from.length)}`,
        inside,
        "external",
        note.title,
      ),
    ledger,
  );
  return {
    ...rekeyed,
    open: Option.map(rekeyed.open, (current) =>
      Option.isNone(current.file) && within(current.path, from)
        ? { ...current, path: `${to}${current.path.slice(from.length)}` }
        : current,
    ),
  };
};

const restored = <F>(ledger: Ledger<F>, drafts: ReadonlyArray<PersistedDraft>): Ledger<F> => ({
  ...ledger,
  counter: ledger.counter + drafts.length,
  recovery: [
    ...ledger.recovery,
    ...drafts.map((draft, index): Kept<F> => ({
      id: ledger.counter + index + 1,
      path: draft.path,
      title: draft.title,
      text: draft.text,
      base: "",
      status: "unsaved",
      reason: "reloaded",
      claimable: false,
      note: Option.none(),
    })),
  ],
});

const step = <F>(ledger: Ledger<F>, event: LedgerEvent<F>): Ledger<F> =>
  Match.valueTags(event, {
    Open: ({ path, file, title }) => open(ledger, path, file, title),
    Close: () => ({ ...leave(ledger), open: Option.none() }),
    Loaded: ({ session, body }) => loaded(ledger, session, body),
    Edited: ({ session, text }) => edited(ledger, session, text),
    SaveStarted: ({ file, text }) =>
      updateNote(ledger, file, (note) => ({
        ...note,
        draft: Option.map(note.draft, (draft) =>
          draft.text === text ? { ...draft, saving: true } : draft,
        ),
      })),
    Saved: ({ file, text }) => saved(ledger, file, text),
    SaveFailed: ({ file, conflict }) => saveFailed(ledger, file, conflict),
    Discarded: ({ file }) =>
      updateNote(ledger, file, (note) => ({ ...note, base: Option.none(), draft: Option.none() })),
    Renamed: ({ file, to, inside, origin }) =>
      relocate(ledger, file, to, inside, origin, nameOf(to)),
    FolderRenamed: ({ from, to, inside }) => folderRenamed(ledger, from, to, inside),
    Arrived: ({ file, path, inside, origin, title }) =>
      relocate(ledger, file, path, inside, origin, title),
    Deleted: ({ path }) => removeWhere(ledger, (note) => within(note.path, path), "deleted"),
    Rescoped: ({ inside }) => removeWhere(ledger, (note) => !inside(note.path), "moved-out"),
    Retitled: ({ file, title }) => updateNote(ledger, file, (note) => ({ ...note, title })),
    Dismissed: ({ id }) => ({
      ...ledger,
      recovery: ledger.recovery.filter((kept) => kept.id !== id),
    }),
    Restored: ({ drafts }) => restored(ledger, drafts),
    Settled: ({ path, body }) => ({
      ...ledger,
      recovery: ledger.recovery.filter(
        (kept) => !(kept.reason === "reloaded" && kept.path === path && kept.text === body),
      ),
    }),
  });

// Only the open note and notes with a draft are tracked.
const prune = <F>(ledger: Ledger<F>): Ledger<F> => {
  const notes = ledger.notes.filter(
    (note) => Option.isSome(note.draft) || isOpen(ledger, note.file),
  );
  return notes.length === ledger.notes.length ? ledger : { ...ledger, notes };
};

export const reduce = <F>(ledger: Ledger<F>, event: LedgerEvent<F>): Ledger<F> =>
  prune(step(ledger, event));
