import { Component, ItemView, type WorkspaceLeaf } from "obsidian";
import { createRoot, type Root } from "react-dom/client";
import { AppShell, type ShellHandle } from "./app";
import { strayHistoryEdit } from "./dom";
import { ErrorBoundary } from "./error-boundary";
import { LedgerStore } from "./ledger-store";
import type FragmentsPlugin from "./main";
import type { SearchScope } from "./search";

export const FRAGMENTS_VIEW = "fragments-view";

// Obsidian stores the view state in the workspace file, where it can be edited
// by hand or written by an older version: validate it instead of trusting its
// shape. A traversal segment in a collection scope would let "New snippet"
// create folders outside the library root.
function restoredScope(scope: SearchScope | undefined): SearchScope {
  if (scope?.kind === "starred" || scope?.kind === "recent") return { kind: scope.kind };
  if (scope?.kind === "tag") return { kind: "tag", value: scope.value ?? "" };
  if (scope?.kind === "collection") {
    const segments = (scope.value ?? "").split("/").map((segment) => segment.trim());
    if (segments.length && segments.every((part) => part && part !== "." && part !== ".."))
      return { kind: "collection", value: segments.join("/") };
  }
  return { kind: "all" };
}

// The part of the UI Obsidian restores with the leaf: which fragment is open,
// the active filters, the view mode and the pad's visibility.
export interface FragmentsViewState {
  selected: string | null;
  scope: SearchScope;
  query: string;
  tagFilter: string;
  sort: "recent" | "name";
  mode: "edit" | "preview";
  mobilePane: "nav" | "list" | "editor";
  scratchOpen: boolean;
}

// What the view serialises into Obsidian's workspace file. The index signature
// keeps it assignable to the base `View.getState()` contract.
export interface SerializedFragmentsState {
  // oxlint-disable-next-line thethracian/no-unsafe-dictionary-type -- Obsidian's workspace contract is an open dictionary; only `fragments` is ours.
  [key: string]: unknown;
  fragments: FragmentsViewState;
}

export class FragmentsView extends ItemView {
  private root: Root | undefined;
  private shell: ShellHandle | null = null;
  private snapshot: FragmentsViewState | null = null;
  private scratchOpen = true;
  // The user toggled the pad during this session. Kept with the view, not the
  // workspace, so it survives a remount but not a restart.
  private scratchChosen = false;
  private closed = false;
  // Commands can run before the first React commit installs the shell; keep
  // their intent instead of dropping it.
  private pending: Array<{
    action: (shell: ShellHandle) => void | Promise<void>;
    resolve: () => void;
  }> = [];

  private install(value: ShellHandle | null): void {
    this.shell = value;
    if (!value) return;
    // A remounted root can accept commands again after an abort.
    this.closed = false;
    const queued = this.pending;
    this.pending = [];
    // A queued command that rejects (or throws) must still settle its caller;
    // otherwise the awaiting command hangs and the rejection goes unhandled.
    for (const item of queued)
      void Promise.resolve()
        .then(() => item.action(value))
        .then(item.resolve, item.resolve);
  }

  private run(action: (shell: ShellHandle) => void | Promise<void>): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.shell) return Promise.resolve(action(this.shell));
    return new Promise((resolve) => this.pending.push({ action, resolve }));
  }

  // The plugin is unloading: a queued command can never run, so settle it
  // instead of leaving onunload's draft flush waiting forever. A committed
  // shell can still flush its draft, so its queue is left alone.
  abortPending(): void {
    if (this.shell) return;
    this.closed = true;
    const queued = this.pending;
    this.pending = [];
    for (const item of queued) item.resolve();
  }

  private store: LedgerStore | undefined;
  private historyGuard: Component | undefined;
  private stopFollowingWindow: (() => void) | undefined;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: FragmentsPlugin,
  ) {
    super(leaf);
  }

  /** This view's drafts and open note; it outlives every React mount of the view. */
  get ledger(): LedgerStore {
    if (this.store) return this.store;
    const store = new LedgerStore(this.plugin.library);
    this.store = store;
    // A bare plugin object (tests) keeps no drafts across sessions.
    const host = this.plugin as Partial<Pick<FragmentsPlugin, "adoptLedger">>;
    host.adoptLedger?.call(this.plugin, store);
    return store;
  }
  getViewType(): string {
    return FRAGMENTS_VIEW;
  }
  getDisplayText(): string {
    return "Fragments";
  }
  getIcon(): string {
    return "blocks";
  }

  // Obsidian serialises the view state with the workspace; the controller reads
  // it at mount and keeps it current.
  getState(): SerializedFragmentsState {
    const state: FragmentsViewState = {
      ...(this.snapshot ?? {
        selected: null,
        scope: { kind: "all" },
        query: "",
        tagFilter: "",
        sort: "recent",
        mode: "edit",
        mobilePane: "list",
      }),
      scratchOpen: this.scratchOpen,
    };
    return { fragments: state };
  }

  async setState(state: { fragments?: Partial<FragmentsViewState> } | null): Promise<void> {
    const stored = state?.fragments;
    this.snapshot = stored
      ? {
          selected: stored.selected ?? null,
          scope: restoredScope(stored.scope),
          query: stored.query ?? "",
          tagFilter: stored.tagFilter ?? "",
          sort: stored.sort === "name" ? "name" : "recent",
          mode: stored.mode === "preview" ? "preview" : "edit",
          mobilePane:
            stored.mobilePane === "nav" || stored.mobilePane === "editor"
              ? stored.mobilePane
              : "list",
          scratchOpen: stored.scratchOpen ?? true,
        }
      : null;
    this.scratchOpen = stored?.scratchOpen ?? true;
    // Obsidian can apply state to a leaf that is already open (a layout reapply
    // or a move between windows). The controller reads the snapshot at mount,
    // so remount to adopt the state the leaf just received.
    if (this.root) {
      this.root.unmount();
      this.root = undefined;
      this.mount();
    }
  }

  readState(): FragmentsViewState | null {
    return this.snapshot;
  }

  rememberState(state: Omit<FragmentsViewState, "scratchOpen">): void {
    this.snapshot = { ...state, scratchOpen: this.scratchOpen };
  }

  readScratchOpen(): boolean {
    return this.scratchOpen;
  }

  readScratchChosen(): boolean {
    return this.scratchChosen;
  }

  rememberScratchOpen(open: boolean): void {
    this.scratchOpen = open;
    this.scratchChosen = true;
    if (this.snapshot) this.snapshot = { ...this.snapshot, scratchOpen: open };
  }

  private mount(): void {
    this.root = createRoot(this.contentEl);
    this.root.render(
      <ErrorBoundary>
        <AppShell plugin={this.plugin} view={this} handle={(value) => this.install(value)} />
      </ErrorBoundary>,
    );
  }

  // Undo past the start of the focused field must not edit another field of
  // the same window (see `strayHistoryEdit`). The guard listens on the window
  // the view lives in, follows the view to another window, and is removed with
  // the view; it acts only on undo that touches Fragments.
  private guardHistory(doc: Document): void {
    this.releaseHistory();
    const guard = new Component();
    guard.registerDomEvent(
      doc,
      "beforeinput",
      (event) => {
        if (strayHistoryEdit(event.inputType, event.target, doc.activeElement, this.contentEl))
          event.preventDefault();
      },
      { capture: true },
    );
    this.historyGuard = this.addChild(guard);
  }

  private releaseHistory(): void {
    if (this.historyGuard) this.removeChild(this.historyGuard);
    this.historyGuard = undefined;
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("fragments-host");
    this.guardHistory(this.containerEl.ownerDocument);
    this.stopFollowingWindow?.();
    this.stopFollowingWindow = this.containerEl.onWindowMigrated((win) =>
      this.guardHistory(win.document),
    );
    this.mount();
  }

  async onClose(): Promise<void> {
    this.stopFollowingWindow?.();
    this.stopFollowingWindow = undefined;
    this.releaseHistory();
    this.root?.unmount();
    this.root = undefined;
    this.install(null);
    // The drafts outlive the view: the next view offers them.
    if (this.store) {
      const host = this.plugin as Partial<Pick<FragmentsPlugin, "retireLedger">>;
      host.retireLedger?.call(this.plugin, this.store);
      this.store.dispose();
      this.store = undefined;
    }
    // A command aimed at a closed view resolves without acting.
    this.abortPending();
  }

  async createFragment(): Promise<void> {
    await this.run((shell) => shell.createFragment());
  }
  openPalette(): void {
    void this.run((shell) => shell.openPalette());
  }
  async saveDraft(): Promise<void> {
    await this.run((shell) => shell.saveDraft());
  }
}
