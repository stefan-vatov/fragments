import { Data, Effect, Option, Result } from "effect";
import type { TFile } from "obsidian";
import {
  emptyLedger,
  noteOf,
  reduce,
  saveTarget,
  type Ledger,
  type LedgerEvent,
} from "./draft-ledger";
import { FragmentConflictError, type DraftIdentity, type FragmentLibrary } from "./library";

/** A draft write that failed; `cause` is the write's error. */
class NoteSaveError extends Data.TaggedError("NoteSaveError")<{ readonly cause: Error }> {}

/**
 * One view's draft ledger: the reducer's state, fed by the library's vault
 * events as they happen, and the writes that persist its drafts. It belongs to
 * the view, not to a React mount, so a remount or a write that settles after
 * the editor left keeps every draft.
 */
export class LedgerStore {
  private state: Ledger<TFile> = emptyLedger();
  private readonly listeners = new Set<() => void>();
  // Our own last write per note, so the next save of the same draft is not
  // mistaken for an external edit; another window's store is another owner.
  private readonly owners = new WeakMap<TFile, DraftIdentity>();
  private readonly detach: () => void;

  constructor(private readonly library: FragmentLibrary) {
    this.detach = library.onLedgerEvent((event) => this.dispatch(event));
  }

  get = (): Ledger<TFile> => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  dispatch = (event: LedgerEvent<TFile>): void => {
    const next = reduce(this.state, event);
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  };

  /** Stops following vault events; the drafts stay readable. */
  dispose(): void {
    this.detach();
  }

  private owner(file: TFile): DraftIdentity {
    const known = this.owners.get(file);
    if (known) return known;
    const created: DraftIdentity = { path: file.path };
    this.owners.set(file, created);
    return created;
  }

  /**
   * Writes a note's own draft to that note's file and records the outcome.
   * Resolves with the write's result; nothing to write is a success.
   */
  persist(file: TFile): Promise<Result.Result<void, NoteSaveError>> {
    return Option.match(saveTarget(this.state, file), {
      onNone: () => Promise.resolve(Result.succeed(undefined)),
      onSome: (target) => {
        this.dispatch({ _tag: "SaveStarted", file, text: target.text });
        return Effect.runPromise(
          Effect.result(
            Effect.tryPromise({
              try: () => this.library.saveNote(file, target.text, target.base, this.owner(file)),
              catch: (error) =>
                new NoteSaveError({
                  cause: error instanceof Error ? error : new Error(String(error)),
                }),
            }),
          ),
        ).then((result) => {
          this.dispatch(
            Result.isSuccess(result)
              ? { _tag: "Saved", file, text: target.text }
              : {
                  _tag: "SaveFailed",
                  file,
                  text: target.text,
                  conflict: result.failure.cause instanceof FragmentConflictError,
                },
          );
          return result;
        });
      },
    });
  }

  /** Whether the ledger still holds `file` as a note (not removed meanwhile). */
  tracks(file: TFile): boolean {
    return Option.isSome(noteOf(this.state, file));
  }
}
