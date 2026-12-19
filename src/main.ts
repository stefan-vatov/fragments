import { Data, Effect, Result } from "effect";
import { Notice, Platform, Plugin, type WorkspaceLeaf, TFile, TFolder } from "obsidian";
import { errorText } from "./errors";
import { FragmentLibrary } from "./library";
import { snapshot, type PersistedDraft } from "./draft-ledger";
import type { LedgerStore } from "./ledger-store";
import {
  DEFAULT_SETTINGS,
  FragmentsSettingTab,
  parseStoredDrafts,
  parseStoredSettings,
  type FragmentsSettings,
} from "./settings";
import { FRAGMENTS_VIEW, FragmentsView } from "./view";

const WINDOW_MARKER = "data-fragments-app-window";

/** Opening or revealing the Fragments view failed; `cause` is the workspace's error. */
class ViewOpenError extends Data.TaggedError("ViewOpenError")<{ readonly cause: unknown }> {}

type Moves = ReadonlyArray<readonly [string, string]>;

export default class FragmentsPlugin extends Plugin {
  settings: FragmentsSettings = { ...DEFAULT_SETTINGS };
  library!: FragmentLibrary;
  private activation: Promise<WorkspaceLeaf | undefined> = Promise.resolve(undefined);
  private unloaded = false;
  private settingsRevision = 0;
  private readonly settingsListeners = new Set<() => void>();
  // Folder renames waiting for Obsidian to re-key their descendants.
  private folderMoves: { moved: Moves; apply: () => void }[] = [];
  // Drafts kept across a reload or a closed view, until a view takes them.
  private draftPool: PersistedDraft[] = [];
  private readonly ledgers = new Set<LedgerStore>();
  private keptWritten = "[]";
  private keptTimer: number | undefined;
  private keptFrozen = false;

  subscribeSettings = (listener: () => void): (() => void) => {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  };

  settingsSnapshot = (): number => this.settingsRevision;

  async onload(): Promise<void> {
    // `loadData()` is `any`; parseStoredSettings decodes every field it trusts.
    const stored = (await this.loadData()) as
      | (Partial<FragmentsSettings> & { drafts?: readonly PersistedDraft[] })
      | null;
    this.settings = { ...this.settings, ...parseStoredSettings(stored) };
    this.draftPool = parseStoredDrafts(stored);
    this.keptWritten = JSON.stringify(this.draftPool);
    this.library = new FragmentLibrary(this.app, this.settings);
    this.registerView(FRAGMENTS_VIEW, (leaf) => new FragmentsView(leaf, this));
    this.addSettingTab(new FragmentsSettingTab(this.app, this));
    this.addRibbonIcon("blocks", "Open Fragments", () => {
      void this.activateView();
    });
    this.addCommand({
      id: "open",
      name: "Open",
      callback: () => {
        void this.activateView();
      },
    });
    this.addCommand({
      id: "new-fragment",
      name: "New snippet",
      callback: () => {
        void this.openAndCreate();
      },
    });
    this.addCommand({
      id: "search",
      name: "Search snippets",
      callback: () => {
        void this.openSearch();
      },
    });
    this.registerObsidianProtocolHandler("fragments", async () => {
      await this.activateView();
    });
    this.app.workspace.onLayoutReady(() => {
      // Restoring the saved layout must not steal focus from the note the user
      // is opening at startup.
      if (this.app.workspace.getLeavesOfType(FRAGMENTS_VIEW).length)
        void this.activateView({ reveal: false });
    });
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (file instanceof TFile) void this.library.refresh(file);
        else if (file instanceof TFolder) this.library.folderTreeChanged();
      }),
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile) void this.library.refresh(file);
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        this.library.remove(file.path);
        // An empty folder evicts no fragment, so the sidebar needs its own signal.
        if (file instanceof TFolder) this.library.folderTreeChanged();
        else if (file.path.toLowerCase() === this.library.scratchpadPath().toLowerCase())
          this.library.scratchpadChanged();
        // A descendant deleted mid-move never reaches its new path.
        this.settleFolderMoves();
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        // The moved paths must be remembered before remove() prunes the subtree.
        const moved = this.library
          .entries()
          .filter((entry) => entry.path === oldPath || entry.path.startsWith(`${oldPath}/`))
          .map((entry) => [entry.path, `${file.path}${entry.path.slice(oldPath.length)}`] as const);
        if (file instanceof TFile) {
          // The note keeps its identity (the file object) and its drafts; the
          // library re-keys it under the new path at once. The open draft is
          // written straight away, to the note's own file.
          this.library.renamed(file, oldPath);
          void this.flushDrafts().catch(() => undefined);
          this.settleFolderMoves();
          return;
        }
        if (!(file instanceof TFolder)) return;
        // A list scoped to the renamed collection follows it once it is applied.
        this.library.folderMoved(oldPath, file.path);
        // Obsidian announces a folder before it re-keys the descendants, each in
        // its own later event. Until then the moved notes exist under neither
        // path for a lookup by the new one, so evicting, saving or reloading now
        // would treat the open draft's note as deleted. Wait for every moved
        // note to leave its old path (re-keyed, or deleted mid-move).
        this.folderMoves.push({
          moved,
          apply: () => this.applyFolderRename(file.path, oldPath),
        });
        this.settleFolderMoves();
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        void this.library.refresh(file);
      }),
    );
    void this.library.load();
  }

  onunload(): void {
    this.unloaded = true;
    this.library.cancel();
    // Every unsaved draft is written to plugin data before the views go: one
    // the closing flush saves is dropped once its file holds that text.
    this.writeKept(true);
    this.keptFrozen = true;
    // Queued commands cannot run once the plugin unloads: settle them so the
    // draft flush below cannot wait forever and the leaves detach promptly.
    for (const leaf of this.app.workspace.getLeavesOfType(FRAGMENTS_VIEW)) {
      if (leaf.view instanceof FragmentsView) leaf.view.abortPending();
    }
    // Detaching the leaves unmounts the editors; persist their drafts first so
    // the last <=700 ms of typing is not lost on quit or plugin reload.
    void this.flushDrafts()
      .catch(() => undefined)
      .finally(() => {
        this.app.workspace.detachLeavesOfType(FRAGMENTS_VIEW);
      });
  }

  /** A view's draft ledger: it takes the drafts a previous session kept. */
  adoptLedger(store: LedgerStore): void {
    this.ledgers.add(store);
    store.subscribe(() => this.scheduleKept());
    const restored = this.draftPool;
    this.draftPool = [];
    if (restored.length) store.dispatch({ _tag: "Restored", drafts: restored });
  }

  /** A closed view's drafts wait in plugin data for the next view. */
  retireLedger(store: LedgerStore): void {
    if (!this.ledgers.delete(store)) return;
    this.draftPool.push(...snapshot(store.get(), true));
    this.scheduleKept();
  }

  private keptDrafts(all: boolean): PersistedDraft[] {
    return [...this.draftPool, ...[...this.ledgers].flatMap((store) => snapshot(store.get(), all))];
  }

  private dataWith(drafts: PersistedDraft[]): FragmentsSettings & { drafts: PersistedDraft[] } {
    return { ...this.settings, drafts };
  }

  // Kept drafts change rarely (a failed save, a conflict, a removal); write
  // them shortly after, and only when they changed.
  private scheduleKept(): void {
    if (this.keptFrozen) return;
    window.clearTimeout(this.keptTimer);
    this.keptTimer = window.setTimeout(() => this.writeKept(false), 300);
  }

  private writeKept(all: boolean): void {
    if (this.keptFrozen) return;
    window.clearTimeout(this.keptTimer);
    const drafts = this.keptDrafts(all);
    const text = JSON.stringify(drafts);
    if (text === this.keptWritten) return;
    this.keptWritten = text;
    void this.saveData(this.dataWith(drafts)).catch((error: Error) => {
      new Notice(`Fragments could not keep its unsaved drafts: ${errorText(error)}`);
    });
  }

  async saveSettings(): Promise<void> {
    const drafts = this.keptDrafts(false);
    this.keptWritten = JSON.stringify(drafts);
    await this.saveData(this.dataWith(drafts));
    this.settingsRevision += 1;
    for (const listener of this.settingsListeners) listener();
  }

  // Flush every open editor before the library switches folders: a draft is
  // only writable while its path is still inside the current folder scope.
  async flushDrafts(): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType(FRAGMENTS_VIEW)) {
      if (leaf.view instanceof FragmentsView) await leaf.view.saveDraft();
    }
  }

  private settleFolderMoves(): void {
    const settled = ({ moved }: { moved: Moves }): boolean =>
      moved.every(([from]) => this.app.vault.getAbstractFileByPath(from) === null);
    const ready = this.folderMoves.filter(settled);
    this.folderMoves = this.folderMoves.filter((move) => !settled(move));
    for (const move of ready) move.apply();
  }

  // Evict the whole old subtree and rebuild under the new path once every
  // moved note is reachable there. Drafts follow their notes' files, so no
  // write needs redirecting.
  private applyFolderRename(path: string, oldPath: string): void {
    this.library.forgetMoved(oldPath);
    const root = this.library.folder();
    if (oldPath === root || root.startsWith(`${oldPath}/`)) {
      this.settings.folder = `${path}${root.slice(oldPath.length)}`;
      // Reload regardless of the save result: a failed write must not leave
      // the library indexing the old path. Surface the failure and retry
      // the persistence once the reload has settled.
      let saveFailed = false;
      void this.saveSettings()
        .catch((error: Error) => {
          saveFailed = true;
          new Notice(`Fragments could not save the new folder: ${errorText(error)}`);
        })
        .then(() => this.library.load())
        .then(() => (saveFailed ? this.saveSettings() : undefined))
        .catch((error: Error) => {
          new Notice(`Fragments could not save the new folder: ${errorText(error)}`);
        });
      return;
    }
    const loaded = this.library.load();
    // load() publishes the moved notes before it first waits, so a list
    // scoped to the moved collection follows it in the same render and
    // keeps its open note.
    this.library.folderMoveApplied(oldPath);
    void loaded.then(() => this.flushDrafts()).catch(() => undefined);
  }

  activateView(options: { reveal?: boolean } = {}): Promise<WorkspaceLeaf | undefined> {
    const reveal = options.reveal ?? true;
    this.activation = this.activation.catch(() => undefined).then(() => this.openView(reveal));
    return this.activation;
  }

  private async openAndCreate(): Promise<void> {
    const leaf = await this.activateView();
    if (leaf?.view instanceof FragmentsView) await leaf.view.createFragment();
  }

  private async openSearch(): Promise<void> {
    const leaf = await this.activateView();
    if (leaf?.view instanceof FragmentsView) leaf.view.openPalette();
  }

  private async openView(reveal: boolean): Promise<WorkspaceLeaf | undefined> {
    if (this.unloaded) return undefined;
    const result = await Effect.runPromise(
      Effect.result(
        Effect.tryPromise({
          try: async () => {
            const workspace = this.app.workspace;
            const leaves = workspace.getLeavesOfType(FRAGMENTS_VIEW);
            // A restored workspace keeps the leaf where the user docked it; only an
            // explicit open moves it into the app window.
            const leaf = this.prepareLeaf(leaves, !reveal);
            if (!(leaf.view instanceof FragmentsView))
              await leaf.setViewState({ type: FRAGMENTS_VIEW, active: reveal });
            if (reveal) {
              await workspace.revealLeaf(leaf);
              // Only an explicit open collapses duplicates; a restored workspace
              // keeps the leaves the user deliberately placed in several windows.
              for (const duplicate of leaves) if (duplicate !== leaf) duplicate.detach();
            }
            return leaf;
          },
          catch: (cause) => new ViewOpenError({ cause }),
        }),
      ),
    );
    if (Result.isSuccess(result)) return result.success;
    new Notice("Fragments could not open.");
    return undefined;
  }

  private prepareLeaf(leaves: WorkspaceLeaf[], keepDock = false): WorkspaceLeaf {
    const workspace = this.app.workspace;
    const leaf =
      this.findWindowLeaf(!keepDock) ??
      leaves.find((item) => item.getContainer() !== workspace.rootSplit) ??
      leaves[0] ??
      workspace.getLeaf(Platform.isDesktopApp ? "window" : "tab");
    if (Platform.isDesktopApp && !keepDock && leaf.getContainer() === workspace.rootSplit)
      workspace.moveLeafToPopout(leaf);
    if (Platform.isDesktopApp && leaf.getContainer() !== workspace.rootSplit) {
      leaf.getContainer().doc.documentElement.setAttribute(WINDOW_MARKER, "true");
    }
    return leaf;
  }

  private findWindowLeaf(createTab: boolean): WorkspaceLeaf | undefined {
    if (!Platform.isDesktopApp) return undefined;
    const workspace = this.app.workspace;
    let found: WorkspaceLeaf | undefined;
    let windowLeaf: WorkspaceLeaf | undefined;
    workspace.iterateAllLeaves((leaf) => {
      const container = leaf.getContainer();
      if (
        !found &&
        container !== workspace.rootSplit &&
        container.doc.documentElement.hasAttribute(WINDOW_MARKER)
      ) {
        windowLeaf ??= leaf;
        found = workspace
          .getLeavesOfType(FRAGMENTS_VIEW)
          .find((candidate) => candidate.getContainer() === container);
      }
    });
    if (!found && windowLeaf && createTab) {
      // A note may have replaced Fragments. Keep that note and open a sibling
      // tab in the same app window; restoring a layout must not change focus.
      workspace.setActiveLeaf(windowLeaf, { focus: false });
      return workspace.getLeaf("tab");
    }
    return found;
  }
}
