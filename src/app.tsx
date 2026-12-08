import { Effect, Match, Result, Option } from "effect";
import {
  type CSSProperties,
  type Dispatch,
  type RefObject,
  type SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { Component, ItemView, MarkdownRenderer, Notice, Platform, TFile, type App } from "obsidian";
import {
  ArrowUpDown,
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Code2,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  Menu,
  PanelBottomClose,
  PanelBottomOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Search,
  SearchX,
  SquareTerminal,
  Star,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type FragmentsPlugin from "./main";
import type { FragmentsView, FragmentsViewState } from "./view";
import { FragmentConflictError, ScratchpadConflictError, TitleWriteError } from "./library";
import type { Fragment, FragmentLibrary } from "./library";
import { reorderOffsets, translateYOf } from "./reorder";
import { snippetFontFamily } from "./settings";
import { findLanguage, highlightCode, languageLabel, LanguageSuggest } from "./languages";
import {
  countTags,
  indexFragments,
  inScope,
  matchingTag,
  matchRanges,
  paletteMatches,
  paletteNewTitle,
  paletteStart,
  rowPreview,
  searchFragments,
  type SearchScope,
} from "./search";
import { paintText } from "./overlay";
import {
  type FocusTarget,
  focusFirst,
  focusLost,
  useFocusAfterRender,
  useFocusWhenRemoved,
} from "./focus";
import { isElement, isNode } from "./dom";
import { listKeyTarget } from "./list-keys";
import { listEmptyState, noSnippetsMatch, noTitlesOrTagsMatch } from "./list-empty";
import { movedCollection, survivingScope, vanishedCollection } from "./collection-scope";
import { normaliseTags, tagCommitNote, tagDraftFor } from "./tags";
import { countCharacters, countWords, formatAge, plural, renameNote } from "./format";
import { errorText, plainError } from "./errors";
import { modKey, nextPane, viewShortcut } from "./shortcuts";
import { isShortWindow, scratchpadShown } from "./scratchpad";

const attempt = <A,>(operation: () => Promise<A>): Promise<Result.Result<A, unknown>> =>
  Effect.runPromise(Effect.result(Effect.tryPromise({ try: operation, catch: (error) => error })));

export interface ShellHandle {
  createFragment: () => Promise<void>;
  openPalette: () => void;
  saveDraft: () => Promise<void>;
}

interface Props {
  plugin: FragmentsPlugin;
  view: FragmentsView;
  handle: (handle: ShellHandle | null) => void;
}

type Dialog = "palette" | "collection" | null;
type MobilePane = "nav" | "list" | "editor";

const labelScope = (scope: SearchScope): string => {
  if (scope.kind === "starred") return "Starred";
  if (scope.kind === "recent") return "Recent";
  if (scope.kind === "collection") return scope.value ?? "Collection";
  if (scope.kind === "tag") return `#${scope.value}`;
  return "All snippets";
};

// A coarse clock for everything rendered from Date.now(): relative ages and the
// Recent cutoff would otherwise freeze until an unrelated library event.
const SHORTCUT = Platform.isMacOS ? "⌘K" : "Ctrl K";
const MODE_SHORTCUT = Platform.isMacOS ? "⌘E" : "Ctrl E";

const useNow = (interval = 60_000): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = (): void => setNow(Date.now());
    const timer = setInterval(tick, interval);
    // A window that slept for hours should not wait for the next minute tick.
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [interval]);
  return now;
};

// The view can live in a popout window: clipboard access and confirmation
// belong to that window, not to the main one behind it.
const windowOf = (view: FragmentsView): Window =>
  view.containerEl.ownerDocument.defaultView ?? window;

// An observer from another window never reports this one's resizes, and the
// view usually lives in a popout: observe with the node's own window's class.
const observerFor = (node: Element): typeof ResizeObserver =>
  (node.ownerDocument.defaultView ?? window).ResizeObserver;

// A message shown in the view's toast: an error is an alert, an info note is
// a polite status.
type InViewMessage = { text: string; tone: "error" | "info" };
type MessageSink = (update: (current: InViewMessage | null) => InViewMessage | null) => void;
// Obsidian puts a Notice in the window it last saw focused, which is the host
// window until the Fragments popout has received focus. Mounted views
// register a sink so the message renders beside the editor whichever window
// has focus; the Notice stays as the fallback when no view is up.
const messageSinks = new Set<MessageSink>();
const inViewNotice = (message: InViewMessage): void => {
  if (messageSinks.size > 0) {
    for (const sink of messageSinks) sink(() => message);
    return;
  }
  new Notice(message.text);
};
// A file system failure reads as a plain reason with a next step, not a code
// and an absolute path.
const errorNotice = (error: Error): void =>
  inViewNotice({ text: plainError(error.message), tone: "error" });
// Takes back an alert that no longer applies, unless another one replaced it.
const withdrawNotice = (message: string): void => {
  for (const sink of messageSinks) sink((current) => (current?.text === message ? null : current));
};
// The alert raised by the last failed fragment save. When that draft then hits
// an external-edit conflict, the banner explains why it is not on disk and the
// older failure (a permission error, say) is stale.
let saveFailure: string | null = null;
const saveFailureNotice = (error: Error): void => {
  saveFailure = plainError(error.message);
  errorNotice(error);
};
const withdrawSaveFailure = (): void => {
  if (saveFailure !== null) withdrawNotice(saveFailure);
  saveFailure = null;
};

// A rename, move or trash refused by an external-edit conflict: the conflict
// banner already explains it and offers the way out, so only other failures
// raise an alert of their own.
const refusalNotice = (error: Error): void => {
  if (error instanceof FragmentConflictError) return;
  errorNotice(error);
};

const TOAST_MS = 10_000;
const TOAST_EXIT_MS = 150;

// The view's toast. A message stays for ten seconds of unattended time: the
// clock pauses while the pointer or focus is on the toast, so it never
// expires mid-read. A message that ends (timed out, dismissed or withdrawn)
// stays mounted for its exit transition as `closing`.
function useInViewMessages() {
  const [message, setMessage] = useState<InViewMessage | null>(null);
  const [shown, setShown] = useState<InViewMessage | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const remaining = useRef(TOAST_MS);
  useEffect(() => {
    const sink: MessageSink = (update) => setMessage(update);
    messageSinks.add(sink);
    return () => {
      messageSinks.delete(sink);
    };
  }, []);
  useEffect(() => {
    remaining.current = TOAST_MS;
    if (message) {
      setShown(message);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setShown(null);
      setHovered(false);
      setFocused(false);
    }, TOAST_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [message]);
  const paused = hovered || focused;
  useEffect(() => {
    if (!message || paused) return undefined;
    const started = Date.now();
    const timer = window.setTimeout(() => setMessage(null), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - started));
    };
  }, [message, paused]);
  return {
    message: message ?? shown,
    closing: message === null && shown !== null,
    dismiss: useCallback(() => setMessage(null), []),
    setHovered,
    setFocused,
  };
}

type Toast = ReturnType<typeof useInViewMessages>;
const NO_TOAST: Toast = {
  message: null,
  closing: false,
  dismiss: () => undefined,
  setHovered: () => undefined,
  setFocused: () => undefined,
};
const ToastContext = createContext<Toast | null>(null);

// Where the toast renders: in the editor column above its footer while the
// fragment is on screen, so it covers neither the text nor the scratchpad
// beside or below it; over the app otherwise (the list or navigation pane
// in the single-pane layout, or no fragment open).
const toastInEditor = (controller: {
  selectedItem: Fragment | undefined;
  narrow: boolean;
  mobilePane: MobilePane;
}): boolean =>
  Boolean(controller.selectedItem) && (!controller.narrow || controller.mobilePane === "editor");

function InViewToast({ placement }: { placement: "editor" | "app" }) {
  const toast = useContext(ToastContext);
  const { message, closing, dismiss, setHovered, setFocused } = toast ?? NO_TOAST;
  const { view } = useAppContext();
  const box = useRef<HTMLDivElement>(null);
  // Where keyboard focus was before it entered the toast. A dismissed or
  // withdrawn toast hands focus back there (or to the text), never to <body>.
  const cameFrom = useRef<Element | null>(null);
  useEffect(() => {
    const node = box.current;
    if (!closing || !node?.contains(node.ownerDocument.activeElement)) return;
    focusFirst(
      // It received focus, so it is focusable.
      () => cameFrom.current as HTMLElement | null,
      () => view.containerEl.querySelector<HTMLElement>("textarea.fragments-editor"),
      () => view.containerEl.querySelector<HTMLElement>("input.fragments-search-input"),
    );
  }, [closing, view]);
  if (!message) return null;
  const error = message.tone === "error";
  return (
    <div
      ref={box}
      data-placement={placement}
      className="fragments-toast"
      role={closing ? undefined : error ? "alert" : "status"}
      aria-hidden={closing || undefined}
      data-tone={message.tone}
      data-state={closing ? "closing" : "open"}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => {
        const from = event.relatedTarget;
        if (isElement(from) && !event.currentTarget.contains(from)) cameFrom.current = from;
        setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <span>{message.text}</span>
      <button
        type="button"
        aria-label={error ? "Dismiss error" : "Dismiss"}
        tabIndex={closing ? -1 : undefined}
        onClick={dismiss}
      >
        <X size={14} />
      </button>
    </div>
  );
}

// A key belongs to Fragments when it is aimed at the view, or at the document
// body while the view is Obsidian's active view: a click on text that cannot
// take focus (the preview) leaves focus on the body of the view's window.
const keyForView = (view: FragmentsView, target: EventTarget | null): boolean => {
  if (!isNode(target)) return true;
  if (view.containerEl.contains(target)) return true;
  const doc = view.containerEl.ownerDocument;
  if (target !== doc.body && target !== doc) return false;
  const workspace = (view as Partial<Pick<FragmentsView, "app">>).app?.workspace;
  return workspace?.getActiveViewOfType(ItemView) === view;
};

// Shortcuts the view acts on only while it can: each reports whether it took
// the key.
interface ViewKeys {
  toggleMode: () => boolean;
  cyclePane: (backwards: boolean) => boolean;
  openSearch: (from: Element | null) => boolean;
}

// A key typed into a text field is text, not a shortcut.
const typingTarget = (target: EventTarget | null): boolean =>
  isElement(target) &&
  (target.matches("input, textarea, select") || (target as HTMLElement).isContentEditable);

function useKeyboard(
  view: FragmentsView,
  save: () => Promise<void>,
  setDialog: Dispatch<SetStateAction<Dialog>>,
  viewKeys: ViewKeys,
): void {
  // The listener stays attached across renders; it reads the latest handlers.
  const keys = useRef(viewKeys);
  keys.current = viewKeys;
  useEffect(() => {
    const doc = view.containerEl.ownerDocument;
    const onKey = (event: KeyboardEvent): void => {
      // The listener sits on the window document so it survives focus moves,
      // but only keys aimed at the Fragments view belong to Fragments.
      const target = event.target;
      if (!keyForView(view, target)) return;
      Option.match(viewShortcut(event, Platform.isMacOS), {
        onNone: () => undefined,
        onSome: (shortcut) =>
          Match.value(shortcut).pipe(
            Match.when("toggle-mode", () => {
              if (!keys.current.toggleMode()) return;
              // Obsidian's keymap already ran its own Mod+E at window capture
              // (toggling a Markdown note's mode needs a Markdown view, so it
              // did nothing here); keep the key from reaching anything else.
              event.preventDefault();
              event.stopPropagation();
            }),
            Match.whenOr("next-pane", "previous-pane", (direction) => {
              if (!keys.current.cyclePane(direction === "previous-pane")) return;
              event.preventDefault();
              event.stopPropagation();
            }),
            Match.when("open-search", () => {
              if (event.isComposing || typingTarget(target)) return;
              if (!keys.current.openSearch(isElement(target) ? target : null)) return;
              // The key opened the field; it must not also be typed into it.
              event.preventDefault();
              event.stopPropagation();
            }),
            Match.exhaustive,
          ),
      });
      if (modKey(event, Platform.isMacOS, "k")) {
        event.preventDefault();
        // Obsidian's own keymap listens on the bubble phase; claiming the key
        // during capture keeps the advertised shortcut alive on Linux, where
        // the editor's Mod+K binding would otherwise swallow it.
        event.stopPropagation();
        // The shortcut toggles the palette; a half-filled form keeps its text.
        setDialog((current) =>
          current === "palette" ? null : current === "collection" ? current : "palette",
        );
      }
      if (modKey(event, Platform.isMacOS, "s")) {
        event.preventDefault();
        // The scratchpad saves itself; its Ctrl+S must not save the fragment.
        if (!(isElement(target) && target.closest(".fragments-scratchpad"))) void save();
      }
      if (event.key === "Escape") setDialog(null);
    };
    // Obsidian's keymap consumes Ctrl+K at window capture on Linux, so the
    // document never sees it. Listen at the same phase; the host has already
    // run preventDefault, but the event still reaches a later window listener.
    const listener = onKey as EventListener;
    const windowTarget = doc.defaultView;
    if (windowTarget) {
      const attached = Effect.runSync(
        Effect.result(
          Effect.try(() => {
            windowTarget.addEventListener("keydown", listener, true);
            return () => windowTarget.removeEventListener("keydown", listener, true);
          }),
        ),
      );
      if (Result.isSuccess(attached)) return attached.success;
    }
    doc.addEventListener("keydown", listener, true);
    return () => doc.removeEventListener("keydown", listener, true);
  }, [save, setDialog, view, keys]);
}

interface DraftOwner {
  path: string | null;
  edits: number;
}

interface PendingDraft {
  owner: DraftOwner;
  path: string;
  text: string;
  expected: string;
}

interface DraftBuffer {
  owner: DraftOwner;
  body: string;
  draft: string;
  dirty: boolean;
}

type Recovered = { path: string; text: string };

type FailedDrafts = Map<
  string,
  { text: string; expected: string; file?: TFile; conflicted: boolean }
>;

// Leaving a fragment (switch, close) writes its pending draft. A failed write
// keeps the text for the next visit; a deleted file surfaces it for recovery.
function useFlushOnLeave(
  library: FragmentLibrary,
  owner: DraftOwner,
  pendingDraft: RefObject<PendingDraft | null>,
  failedDrafts: RefObject<FailedDrafts>,
  saved: (writing: PendingDraft) => void,
  keepDeleted: (writing: PendingDraft) => void,
): void {
  useEffect(
    () => () => {
      const writing = pendingDraft.current;
      if (writing?.owner === owner)
        void library
          .saveBody(writing.path, writing.text, writing.expected, writing.owner)
          .then(() => saved(writing))
          .catch((error: Error) => {
            // The text moves to the recovery block or the failed-draft store
            // below; the pending slot no longer holds anything this editor
            // can write, so it must not keep blocking the next note's saves.
            if (pendingDraft.current === writing) pendingDraft.current = null;
            if (library.fileStamp(writing.path) === undefined) {
              // The file was deleted while the editor was open: surface the text
              // for recovery instead of stranding it under a dead path.
              keepDeleted(writing);
              return;
            }
            const conflictedSave = error instanceof FragmentConflictError;
            failedDrafts.current.set(writing.path, {
              text: writing.text,
              expected: writing.expected,
              file: library.fileAt(writing.path),
              conflicted: conflictedSave,
            });
            // A conflict is explained by the banner when the note is reopened.
            if (!conflictedSave) saveFailureNotice(error);
          });
    },
    [owner, library, saved, pendingDraft, failedDrafts, keepDeleted],
  );
}

// A write landed: the buffer's baseline becomes the written text, and it stays
// dirty only if newer edits are already queued behind it.
function useSavedWrite(
  failedDrafts: RefObject<FailedDrafts>,
  pendingDraft: RefObject<PendingDraft | null>,
  setBuffer: Dispatch<SetStateAction<DraftBuffer | null>>,
) {
  return useCallback(
    (writing: PendingDraft): void => {
      failedDrafts.current.delete(writing.path);
      const latest = pendingDraft.current;
      if (latest === writing) pendingDraft.current = null;
      setBuffer((current) =>
        current?.owner === writing.owner
          ? { ...current, body: writing.text, dirty: latest !== writing && current.dirty }
          : current,
      );
    },
    [failedDrafts, pendingDraft, setBuffer],
  );
}

// A conflict explains why the draft is not on disk; an older save failure's
// alert no longer applies.
function useWithdrawnOnConflict(conflicted: boolean): void {
  useEffect(() => {
    if (conflicted) withdrawSaveFailure();
  }, [conflicted]);
}

// Drafts whose file is gone, offered one at a time in the recovery block.
function useRecoveries(
  library: FragmentLibrary,
  owner: DraftOwner,
  failedDrafts: RefObject<FailedDrafts>,
  revision: number,
) {
  const [recoveries, setRecoveries] = useState<Recovered[]>([]);
  const setRecovered = useCallback((item: Recovered): void => {
    setRecoveries((current) => [...current.filter((entry) => entry.path !== item.path), item]);
  }, []);
  const dropRecovered = useCallback((path: string): void => {
    setRecoveries((current) => current.filter((entry) => entry.path !== path));
  }, []);
  // A kept draft whose file is deleted while its note is not open would
  // otherwise stay out of reach: offer it in the recovery block. The draft is
  // still kept for the note, so an external re-creation returns it as a
  // conflict, until the user dismisses it.
  // The titles of notes that may leave a draft behind, read while their files
  // exist, so the block can name a draft's note after the file is gone.
  const titles = useRef(new Map<string, string>());
  useEffect(() => {
    for (const entry of library.entries())
      if (entry.path === owner.path || failedDrafts.current.has(entry.path))
        titles.current.set(entry.path, entry.title);
    for (const [path, failed] of failedDrafts.current)
      if (path !== owner.path && library.fileStamp(path) === undefined)
        setRecoveries((current) =>
          current.some((entry) => entry.path === path)
            ? current
            : [...current, { path, text: failed.text }],
        );
  }, [library, owner, revision]);

  // A note renamed or moved through Obsidian keeps its failed or conflicted
  // draft: returning to it under the new path shows the draft and its state.
  // A path that already holds a kept draft keeps that one.
  useEffect(
    () =>
      library.onNoteRenamed((from, to) => {
        const failed = failedDrafts.current.get(from);
        const title = titles.current.get(from);
        if (title !== undefined) titles.current.set(to, title);
        if (!failed || failedDrafts.current.has(to)) return;
        failedDrafts.current.delete(from);
        failedDrafts.current.set(to, failed);
      }),
    [library, failedDrafts],
  );

  // Dismissing discards the draft for good: nothing kept for that note returns.
  const dismissRecovered = useCallback((): void => {
    setRecoveries(([first, ...rest]) => {
      if (first) failedDrafts.current.delete(first.path);
      return rest;
    });
  }, []);

  // A note Fragments itself creates at, renames to, or moves to the path of a
  // deleted one is not that note re-created: it opens as it is, and a kept
  // draft stays in the recovery block.
  const forgetArrived = useCallback(
    (path: string): void => {
      const failed = failedDrafts.current.get(path);
      if (!failed) return;
      failedDrafts.current.delete(path);
      setRecovered({ path, text: failed.text });
    },
    [setRecovered],
  );

  // A draft whose file is deleted while its note is open is offered in the
  // recovery block and stays kept for the note, so an external re-creation
  // returns it as a conflict until it is dismissed (as for a draft deleted
  // while another note is open).
  const keepDeleted = useCallback(
    (writing: PendingDraft): void => {
      failedDrafts.current.set(writing.path, {
        text: writing.text,
        expected: writing.expected,
        conflicted: true,
      });
      setRecovered({ path: writing.path, text: writing.text });
    },
    [setRecovered],
  );

  // The block shows the oldest draft and how many are queued behind it.
  const recovered = useMemo(() => {
    const first = recoveries[0];
    if (!first) return null;
    const fileName = (first.path.split("/").pop() ?? first.path).replace(/\.md$/i, "");
    return {
      ...first,
      title: titles.current.get(first.path) ?? fileName,
      queued: recoveries.length,
    };
  }, [recoveries]);

  return {
    recovered,
    keepDeleted,
    dropRecovered,
    dismissRecovered,
    forgetArrived,
  };
}

// Returning to a path, or reusing an untitled filename, starts a new buffer.
// An external rename or move of the open note is the same draft under a new
// path: its owner follows the note, so the buffer, its pending save and the
// keystrokes typed meanwhile are kept instead of re-read from the file. A move
// onto the path of a kept draft is that note re-created: a new owner returns
// the kept draft as a conflict (the moved note's own draft is flushed on leave).
function useDraftOwner(
  library: FragmentLibrary,
  selected: string | null,
  creationRevision: number,
  failedDrafts: RefObject<FailedDrafts>,
): DraftOwner {
  const current = useRef<{ owner: DraftOwner; revision: number } | null>(null);
  const previous = current.current;
  if (previous && previous.revision === creationRevision) {
    const { owner } = previous;
    if (owner.path === selected) return owner;
    if (
      owner.path !== null &&
      selected !== null &&
      library.relocation(owner.path) === selected &&
      !failedDrafts.current.has(selected)
    ) {
      owner.path = selected;
      return owner;
    }
  }
  const owner: DraftOwner = { path: selected, edits: 0 };
  current.current = { owner, revision: creationRevision };
  return owner;
}

// A draft queued before its note moved is written to the new path: the old
// one may hold a different note by the time the write runs.
function useQueuedDraftFollows(pendingDraft: RefObject<PendingDraft | null>, owner: DraftOwner) {
  useEffect(() => {
    const queued = pendingDraft.current;
    if (queued?.owner === owner && owner.path !== null && queued.path !== owner.path)
      queued.path = owner.path;
  });
}

function useDraft(library: FragmentLibrary, selected: string | null, creationRevision: number) {
  // A draft whose save failed must survive the owner change that follows a
  // switch; the path plus the file object identify the file it belongs to.
  const failedDrafts = useRef<FailedDrafts>(new Map());
  const owner = useDraftOwner(library, selected, creationRevision, failedDrafts);
  const [buffer, setBuffer] = useState<DraftBuffer | null>(null);
  // Failed autosaves belong to the draft that failed: another fragment's
  // first save must not inherit its backoff.
  const [failures, setFailures] = useState<{ owner: DraftOwner; count: number } | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  // The draft whose save found the file changed on disk. Saves stay fenced
  // until the user copies the draft out and loads the file version.
  const [conflict, setConflict] = useState<DraftOwner | null>(null);
  // Counts explicit saves that landed; the footer confirms each one.
  const [savedTick, setSavedTick] = useState(0);
  const pendingDraft = useRef<PendingDraft | null>(null);
  useQueuedDraftFollows(pendingDraft, owner);
  const revision = useSyncExternalStore(library.subscribe, library.snapshot);
  // The file's own stamp, not the row's "last edited" time: that time stays on
  // our last body save, so a later external edit would never reach the editor.
  const diskStamp = owner.path ? library.fileStamp(owner.path) : undefined;
  const { recovered, keepDeleted, dropRecovered, dismissRecovered, forgetArrived } = useRecoveries(
    library,
    owner,
    failedDrafts,
    revision,
  );
  const ready = buffer?.owner === owner;
  const body = ready ? buffer.body : "";
  // Readable from the effect below without re-subscribing on every keystroke.
  const bodyRef = useRef(body);
  bodyRef.current = body;
  const draft = ready ? buffer.draft : "";
  const dirty = ready && buffer.dirty;
  const conflicted = conflict !== null && conflict === owner;
  const saveAttempt = failures?.owner === owner ? failures.count : 0;
  useWithdrawnOnConflict(conflicted);

  const saved = useSavedWrite(failedDrafts, pendingDraft, setBuffer);

  useEffect(() => {
    if (!owner.path) {
      setBuffer(null);
      return undefined;
    }
    if (pendingDraft.current?.owner === owner) return undefined;
    // A failed save kept this path's text; restore it instead of re-reading the
    // file, and let the autosave effect retry the write.
    const failed = failedDrafts.current.get(owner.path);
    if (failed) {
      // The path may now hold a different file (deleted and re-created). The
      // draft is neither dropped silently nor written over the new file: it
      // returns as a conflict, so the user copies it out or loads the file.
      // An edit while away keeps the file, so the draft returns and its next
      // save meets the conflict instead of the file being adopted silently.
      const file = library.fileAt(owner.path);
      const replaced = failed.file !== undefined && file !== undefined && failed.file !== file;
      // The editor holds the draft now: a later failed save stores it again,
      // and the recovery block no longer offers it.
      const path = owner.path;
      failedDrafts.current.delete(path);
      dropRecovered(path);
      owner.edits += 1;
      pendingDraft.current = {
        owner,
        path: owner.path,
        text: failed.text,
        expected: failed.expected,
      };
      setBuffer({ owner, body: failed.expected, draft: failed.text, dirty: true });
      // Returning to a conflicted note keeps its draft and its way out.
      if (failed.conflicted || replaced) setConflict(owner);
      setReadFailed(false);
      return undefined;
    }
    // The index pass already read the body we just wrote (or a star/tag edit
    // left it untouched); reading it back would only churn the buffer and
    // re-render the preview for no visible change.
    if (bodyRef.current && library.indexedBody(owner.path) === bodyRef.current) return undefined;
    let active = true;
    const edits = owner.edits;
    setReadFailed(false);
    void library
      .read(owner.path)
      .then((text) => {
        if (!active || owner.edits !== edits || pendingDraft.current?.owner === owner) return;
        setBuffer({ owner, body: text, draft: text, dirty: false });
        setReadFailed(false);
      })
      .catch((error: Error) => {
        if (!active) return;
        // A delete or external folder rename is already explained by the
        // recovery banner; a "no longer available" toast would contradict it.
        if (!owner.path || library.fileStamp(owner.path) === undefined) return;
        // The editor must not keep pretending to load: offer a retry instead.
        setReadFailed(true);
        errorNotice(error);
      });
    return () => {
      active = false;
    };
  }, [owner, diskStamp, library, readAttempt, dropRecovered]);

  // An external delete (including a trash in another window) removes the file
  // without a save attempt here; keep the pending text reachable instead of
  // letting the row's disappearance take the draft with it.
  useEffect(() => {
    if (!dirty || !owner.path || library.fileStamp(owner.path) !== undefined) return;
    const writing = pendingDraft.current;
    if (writing?.owner === owner) keepDeleted(writing);
  }, [dirty, library, owner, revision, keepDeleted]);

  const retryRead = useCallback((): void => {
    setReadFailed(false);
    setReadAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!dirty || conflicted) return undefined;
    // First save after a pause; after a failure, retry with backoff so a transient
    // error (sync lock, slow disk) does not strand the draft until the next keystroke.
    const delay = saveAttempt === 0 ? 700 : Math.min(8_000, 500 * 2 ** (saveAttempt - 1));
    const timer = window.setTimeout(() => {
      const writing = pendingDraft.current;
      if (!writing || writing.owner !== owner || writing.text !== draft) return;
      void library
        .saveBody(writing.path, writing.text, writing.expected, writing.owner)
        .then(() => {
          setFailures(null);
          saved(writing);
        })
        .catch((error: Error) => {
          // The file behind the draft is gone: keep the text reachable, and let
          // the recovery banner explain it instead of a "no longer available" toast.
          if (library.fileStamp(writing.path) === undefined) {
            keepDeleted(writing);
            return;
          }
          // Retrying cannot resolve an external edit: show the conflict banner
          // and stop until the user chooses.
          if (error instanceof FragmentConflictError) {
            if (pendingDraft.current === writing) setConflict(owner);
            return;
          }
          saveFailureNotice(error);
          // Capped so a persistent failure does not loop forever.
          setFailures((current) => {
            const count = current?.owner === owner ? current.count : 0;
            return { owner, count: count < 5 ? count + 1 : count };
          });
        });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [owner, draft, dirty, conflicted, library, saved, saveAttempt, keepDeleted]);

  useFlushOnLeave(library, owner, pendingDraft, failedDrafts, saved, keepDeleted);

  const save = useCallback(
    async (notify = true) => {
      let writing = pendingDraft.current;
      // Nothing to write: an explicit save of a clean, loaded fragment still
      // confirms, so a habitual Ctrl+S after autosave is not met with silence.
      // A draft left by another fragment (still flushing as the editor left
      // it) is not this fragment's to write.
      if (writing?.owner !== owner) {
        if (notify && owner.path && ready && !dirty && !conflicted && !readFailed) {
          setSavedTick((current) => current + 1);
        }
        return;
      }
      // The banner already offers the way out; a user save cannot succeed
      // against the changed file. Internal callers still see the rejection.
      if (conflicted && notify) return;
      const operation = (async () => {
        while (writing?.owner === owner) {
          await library.saveBody(writing.path, writing.text, writing.expected, writing.owner);
          saved(writing);
          writing = pendingDraft.current;
        }
        if (notify) setSavedTick((current) => current + 1);
      })();
      const result = await attempt(() => operation);
      if (Result.isFailure(result)) {
        const error = result.failure;
        const conflictedSave = error instanceof FragmentConflictError;
        if (conflictedSave && pendingDraft.current?.owner === owner) setConflict(owner);
        if (!notify) {
          await operation;
          return;
        }
        const failed = pendingDraft.current;
        if (failed && library.fileStamp(failed.path) === undefined) {
          keepDeleted(failed);
          return;
        }
        if (!conflictedSave) saveFailureNotice(error as Error);
      }
    },
    [owner, ready, dirty, conflicted, readFailed, library, saved, keepDeleted],
  );

  // The explicit exit from a conflict: drop the draft and adopt the file as it
  // is on disk now, the same way the scratchpad's Reload does.
  const loadFileVersion = useCallback((): void => {
    const path = owner.path;
    if (!path) return;
    owner.edits += 1;
    const edits = owner.edits;
    if (pendingDraft.current?.owner === owner) pendingDraft.current = null;
    failedDrafts.current.delete(path);
    dropRecovered(path);
    setFailures(null);
    void library
      .read(path)
      .then((text) => {
        if (owner.edits !== edits) return;
        setBuffer({ owner, body: text, draft: text, dirty: false });
        setConflict((current) => (current === owner ? null : current));
        setReadFailed(false);
      })
      .catch((error: Error) => {
        if (owner.edits !== edits) return;
        errorNotice(error);
      });
  }, [owner, library, dropRecovered]);

  const edit = (path: string, text: string): void => {
    if (!ready || path !== owner.path) return;
    owner.edits++;
    pendingDraft.current = { owner, path, text, expected: body };
    setBuffer({ owner, body, draft: text, dirty: true });
  };

  return {
    body,
    draft,
    dirty,
    conflicted,
    loadFileVersion,
    ready,
    readFailed,
    retryRead,
    save,
    savedTick,
    edit,
    recovered,
    dismissRecovered,
    forgetArrived,
  };
}

function Preview({
  body,
  path,
  view,
  plugin,
  language,
}: {
  body: string;
  path: string;
  view: FragmentsView;
  plugin: FragmentsPlugin;
  language: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    element.replaceChildren();
    if (findLanguage(language)?.id === "markdown") {
      // MarkdownRenderer.render resolves asynchronously, so a render for a
      // fragment the user already left must not write into the live element.
      // Render into a detached staging node and swap it in only if this effect
      // is still current.
      const staging = element.ownerDocument.createElement("div");
      // Embeds and post-processors register on the owning component; give each
      // render its own so it can be unloaded when the preview goes away instead
      // of accumulating on the long-lived view.
      const component = new Component();
      let cancelled = false;
      void MarkdownRenderer.render(plugin.app, body, staging, path, component)
        .then(() => {
          if (cancelled || !ref.current) return;
          ref.current.replaceChildren(...staging.childNodes);
        })
        .catch(() => {
          if (cancelled || !ref.current) return;
          // A throwing post-processor or embed must not leave a blank pane.
          const error = element.ownerDocument.createElement("p");
          error.className = "fragments-preview-error";
          error.textContent = "This snippet could not be previewed.";
          ref.current.replaceChildren(error);
        });
      return () => {
        cancelled = true;
        component.unload();
      };
    }
    const code = element.createEl("pre").createEl("code");
    highlightCode(code, body, language);
    return undefined;
  }, [body, path, view, plugin, language]);
  return <div className="fragments-preview markdown-rendered" ref={ref} />;
}

// Keys typed while the text is briefly read-only (its note is loading, or a
// title rename is moving it) are kept and inserted at the caret once it is
// editable, instead of being dropped. Leaving the field forgets them.
function useTypeAhead(
  textarea: RefObject<HTMLTextAreaElement | null>,
  body: string,
  readOnly: boolean,
  onChange: (text: string) => void,
) {
  const pending = useRef("");
  const caret = useRef<number | null>(null);
  // Flush in the commit that makes the field editable, before the browser can
  // insert another key natively, and from the field's own text: a key typed
  // after the commit must not be overwritten by text from the render.
  useLayoutEffect(() => {
    const element = textarea.current;
    if (readOnly || !pending.current || !element) return;
    if (element.ownerDocument.activeElement !== element) {
      pending.current = "";
      return;
    }
    const typed = pending.current;
    pending.current = "";
    const text = element.value;
    const start = Math.min(element.selectionStart, text.length);
    const end = Math.min(element.selectionEnd, text.length);
    caret.current = start + typed.length;
    onChange(text.slice(0, start) + typed + text.slice(end));
  }, [readOnly, body, onChange, textarea]);
  useLayoutEffect(() => {
    const element = textarea.current;
    if (caret.current === null || !element) return;
    element.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [body, textarea]);
  return {
    onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
      if (!readOnly || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.nativeEvent.isComposing) return;
      const key = event.key === "Enter" ? "\n" : event.key === "Tab" ? null : event.key;
      if (key === null || key.length !== 1) return;
      event.preventDefault();
      pending.current += key;
    },
    onBlur: (): void => {
      pending.current = "";
    },
  };
}

function HighlightedEditor({
  path,
  body,
  language,
  readOnly,
  onChange,
}: {
  path: string;
  body: string;
  language: string;
  readOnly: boolean;
  onChange: (text: string) => void;
}) {
  const labelId = useLabelId();
  const pre = useRef<HTMLPreElement>(null);
  const code = useRef<HTMLElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  // What the overlay last showed in full colour; a different fragment, grammar
  // or load state is a new picture, not an edit of the old one.
  const painted = useRef<string | null>(null);
  const syncScroll = useCallback((): void => {
    if (!pre.current || !textarea.current) return;
    pre.current.scrollTop = textarea.current.scrollTop;
    pre.current.scrollLeft = textarea.current.scrollLeft;
  }, []);
  useLayoutEffect(() => {
    const element = code.current;
    if (!element) return undefined;
    // The textarea text is transparent: the overlay is the only visible copy, so
    // it must match before the browser paints. The trailing newline gives the
    // overlay the same last empty line the textarea shows after Enter.
    const source = `${body}\n`;
    const identity = JSON.stringify([path, language, readOnly]);
    if (painted.current !== identity) {
      painted.current = identity;
      highlightCode(element, source, language);
      syncScroll();
      return undefined;
    }
    paintText(element, source);
    syncScroll();
    // Re-tokenising a large body on every keystroke makes typing lag; recolour
    // shortly after the last change instead.
    const timer = window.setTimeout(() => {
      highlightCode(element, source, language);
      syncScroll();
    }, 100);
    return () => window.clearTimeout(timer);
  }, [path, body, language, readOnly, syncScroll]);
  const typedAhead = useTypeAhead(textarea, body, readOnly, onChange);
  return (
    <div className="fragments-highlight-editor">
      {/* A scrollable box is a tab stop in Chromium; this mirror is not one. */}
      <pre ref={pre} aria-hidden="true" tabIndex={-1}>
        <code ref={code} />
      </pre>
      <textarea
        ref={textarea}
        dir="auto"
        className="fragments-editor"
        aria-labelledby={labelId("text")}
        spellCheck={false}
        value={body}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={typedAhead.onKeyDown}
        onBlur={typedAhead.onBlur}
        onScroll={syncScroll}
        placeholder={readOnly ? "Loading snippet…" : "Write your snippet…"}
      />
    </div>
  );
}

function LanguageInput({
  item,
  library,
  plugin,
}: {
  item: Fragment;
  library: FragmentLibrary;
  plugin: FragmentsPlugin;
}) {
  const labelId = useLabelId();
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(languageLabel(item.language));
  const selected = useRef<string | null>(null);
  // Escape abandoned the typed text; the blur that follows must not commit it.
  const cancelled = useRef(false);
  const commit = useCallback(
    (value: string) => {
      const choice = findLanguage(value);
      if (!choice) {
        // A typo or an unsupported grammar must not look like the edit was ignored.
        if (value.trim())
          inViewNotice({ text: `Unknown language: ${value.trim()}.`, tone: "info" });
        setText(languageLabel(item.language));
        return;
      }
      setText(choice.label);
      if (choice.id !== item.language)
        void library.updateProperties(item.path, { language: choice.id }).catch(errorNotice);
    },
    [item.language, item.path, library],
  );
  // A committed pick changes the language under the focused field; keep the
  // field (remounting it would drop focus) and follow outside changes only
  // while the user is not editing it.
  useEffect(() => {
    const input = ref.current;
    if (input && input === input.ownerDocument.activeElement) return;
    setText(languageLabel(item.language));
  }, [item.language]);
  useEffect(() => {
    const input = ref.current;
    const target = input?.ownerDocument.defaultView;
    if (!input || !target) return undefined;
    // Escape cancels the edit in place and shows the committed language again.
    // Obsidian's suggester claims Escape at window capture to close its list,
    // so the field itself never sees the key; listen at the same phase.
    const cancel = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.target !== input) return;
      cancelled.current = true;
      selected.current = null;
      setText(languageLabel(item.language));
    };
    target.addEventListener("keydown", cancel, true);
    return () => target.removeEventListener("keydown", cancel, true);
  }, [item.language]);
  // One suggester per field for its whole life: a new one per language change
  // would stack another live list on the same input. The pick goes through a
  // ref so it always commits against the current language.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    if (!ref.current) return undefined;
    const suggest = new LanguageSuggest(plugin.app, ref.current, (choice) => {
      selected.current = choice.id;
      commitRef.current(choice.id);
    });
    return () => suggest.close();
  }, [plugin.app]);
  return (
    <PropertyField icon={<Code2 size={14} />}>
      <input
        dir="auto"
        ref={ref}
        className="fragments-language-input"
        aria-labelledby={labelId("language")}
        value={text}
        placeholder="Language"
        autoComplete="off"
        onChange={(event) => {
          selected.current = null;
          cancelled.current = false;
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          // With no suggestion to pick (the list is closed), Enter commits the
          // typed text, so an unknown language is reported now, not on blur.
          // A pick the suggester just made already committed.
          if (event.key !== "Enter" || event.nativeEvent.isComposing || event.defaultPrevented)
            return;
          if (selected.current) return;
          event.preventDefault();
          commit(text);
          // The blur that follows has nothing new to commit.
          selected.current = text;
        }}
        onBlur={() => {
          if (cancelled.current) {
            cancelled.current = false;
            return;
          }
          if (selected.current) {
            selected.current = null;
            return;
          }
          commit(text);
        }}
      />
    </PropertyField>
  );
}

// Text with the query's terms marked, to show why a result matched.
function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={start} className="fragments-hit">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

// A row shows this many tags and counts the rest.
const ROW_TAGS = 2;

function ResultRow({
  item,
  query,
  position,
  count,
  idPrefix,
  rowHeight,
  isSelected,
  tabbable,
  indexing,
  open,
  onKeyDown,
}: {
  item: Fragment;
  query: string;
  position: number;
  count: number;
  idPrefix: string;
  rowHeight: number;
  isSelected: boolean;
  tabbable: boolean;
  indexing: (path: string) => boolean;
  open: (path: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>, position: number) => void;
}) {
  // Only a window of rows exists in the DOM: the set size and position tell a
  // screen reader where this row sits in the whole list. The name is the title;
  // tags and age are its description.
  const { now } = useAppContext();
  const id = `${idPrefix}-${position}`;
  const shownTags = item.tags.slice(0, ROW_TAGS);
  const longestTag = Math.max(0, ...shownTags.map((tag) => tag.length));
  return (
    <button
      data-path={item.path}
      role="option"
      aria-selected={isSelected}
      aria-setsize={count}
      aria-posinset={position + 1}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-meta`}
      className={`fragments-result ${isSelected ? "is-selected" : ""}`}
      tabIndex={tabbable ? 0 : -1}
      style={{ top: position * rowHeight }}
      onClick={() => open(item.path)}
      onKeyDown={(event) => onKeyDown(event, position)}
    >
      <span className="fragments-result-title">
        <span className="fragments-result-name" id={`${id}-title`} dir="auto" title={item.title}>
          <Highlight text={item.title} query={query} />
        </span>
        {item.starred && <Star size={12} fill="currentColor" />}
      </span>
      <span className="fragments-result-preview" dir="auto">
        {item.preview ? (
          <Highlight text={rowPreview(item, query)} query={query} />
        ) : indexing(item.path) ? (
          "Indexing…"
        ) : (
          "No content yet"
        )}
      </span>
      <span className="fragments-result-meta" id={`${id}-meta`}>
        <span>
          {/* Only the longest tag shrinks, so a short one is never cut to
              make room for it. */}
          {shownTags.map((tag) => (
            <small key={tag} dir="auto" style={{ flexShrink: tag.length === longestTag ? 1 : 0 }}>
              <Highlight text={`#${tag}`} query={query} />
            </small>
          ))}
          {item.tags.length > ROW_TAGS && (
            <small
              className="fragments-result-more"
              title={item.tags
                .slice(ROW_TAGS)
                .map((tag) => `#${tag}`)
                .join(" ")}
            >
              <span aria-hidden="true">+{item.tags.length - ROW_TAGS}</span>
              <span className="fragments-sr-only">
                {plural(item.tags.length - ROW_TAGS, "more tag", "more tags")}
              </span>
            </small>
          )}
        </span>
        <time
          dateTime={new Date(item.modified).toISOString()}
          title={new Date(item.modified).toLocaleString()}
        >
          {formatAge(item.modified, now)}
        </time>
      </span>
    </button>
  );
}

// A scroll offset clamped to the list: never above its first row or past the
// point where its last row reaches the bottom of the viewport.
const keepInList = (value: number, count: number, rowHeight: number, viewHeight: number): number =>
  Math.round(Math.max(0, Math.min(value, count * rowHeight - viewHeight)));

// Rows that a save or rename reordered slide from their old place to the new
// one, the moved row above the rest. Called only when the list did not scroll
// for the reorder, so the movement in the content is what the eye sees; none
// under reduced motion. The rows keep their layout position; the glide is a
// transform animation over it.
const glideReorderedRows = (
  node: HTMLElement,
  before: ReadonlyMap<string, number>,
  after: ReadonlyArray<readonly [string, number]>,
  rowHeight: number,
): void => {
  const win = node.ownerDocument.defaultView ?? window;
  if (win.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [path, rows] of reorderOffsets(before, after)) {
    const row = node.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
    if (!row) continue;
    // A row still gliding from an earlier reorder starts from where it is
    // drawn, not from its old slot, so it does not jump.
    const drawn = translateYOf(win.getComputedStyle(row).transform);
    for (const animation of row.getAnimations()) animation.cancel();
    row.animate(
      [{ transform: `translateY(${rows * rowHeight + drawn}px)` }, { transform: "none" }],
      { duration: 200, easing: "cubic-bezier(0.77, 0, 0.175, 1)" },
    );
  }
};

// Rows outside the viewport are not rendered, except the selected one: it keeps
// the list's tab stop and keyboard focus while the list scrolls.
const renderedRows = (start: number, end: number, selectedIndex: number): number[] => {
  const rows: number[] = [];
  if (selectedIndex >= 0 && selectedIndex < start) rows.push(selectedIndex);
  for (let index = start; index < end; index++) rows.push(index);
  if (selectedIndex >= end) rows.push(selectedIndex);
  return rows;
};

const openRow = '.fragments-result[aria-selected="true"]';

// The open note's row leaves the list while a rename or move re-indexes it,
// taking focus with it; a moved folder can empty the list on the way. Once its
// row is back (under the new path, or in the scope that followed it), focus
// returns to it. A note that settled outside the list (moved out of the
// scope) has no row to return to: focus goes to the list search, as when the
// list has no row to land on. Either way only while focus has gone nowhere
// else meanwhile.
function useOpenRowFocusKept(
  pane: RefObject<HTMLElement | null>,
  rowBack: boolean,
  rowGone: boolean,
  search: FocusTarget,
) {
  const held = useRef<Element | null>(null);
  useEffect(() => {
    const node = pane.current;
    if (!node) return;
    const doc = node.ownerDocument;
    const row = held.current;
    if (row && !row.isConnected) {
      if (!focusLost(doc)) held.current = null;
      else if (rowBack) {
        held.current = null;
        focusFirst(() => node.querySelector<HTMLElement>(openRow));
      } else if (rowGone) {
        held.current = null;
        focusFirst(search);
      }
      return;
    }
    // A click focuses a row before it is selected: look again once the
    // selection has rendered.
    const active = doc.activeElement;
    held.current = active && node.contains(active) && active.matches(openRow) ? active : null;
  });
  return (event: React.FocusEvent<HTMLElement>): void => {
    held.current = event.target.matches(openRow) ? event.target : null;
  };
}

function VirtualList({
  items,
  query,
  selected,
  select,
  open,
  enter,
  resetKey,
  indexing,
}: {
  items: Fragment[];
  /** The search the rows mark their matches for. */
  query: string;
  selected: string | null;
  /** Selection only: arrow keys walk the list without leaving it. */
  select: (path: string) => void;
  /** Selection plus the editor pane in single-pane layouts (click). */
  open: (path: string) => void;
  /** Enter on a row: open it and move on to its text. */
  enter: (path: string) => void;
  resetKey: string;
  indexing: (path: string) => boolean;
}) {
  const labelId = useLabelId();
  const viewport = useRef<HTMLDivElement>(null);
  const idPrefix = `fragments-row${useId().replace(/:/g, "")}`;
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  // The row the last navigation key moved to. Focus follows a frame later, so a
  // key repeated before then must continue from here, not from the old row.
  const cursor = useRef<number | null>(null);
  const rowHeight = 88;
  useEffect(() => {
    const node = viewport.current;
    if (!node) return undefined;
    const observer = new (observerFor(node))(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const selectedIndex = selected ? items.findIndex((item) => item.path === selected) : -1;
  const scrollTo = (node: HTMLElement, value: number): void => {
    const next = keepInList(value, items.length, rowHeight, node.clientHeight || height);
    node.scrollTop = next;
    setScrollTop(next);
  };
  // The selected row's last place, to tell a reorder from a new list.
  const anchor = useRef<{ resetKey: string; path: string | null; index: number } | null>(null);
  // Where each rendered row was in the last commit, for the reorder glide.
  const shownRows = useRef<ReadonlyMap<string, number>>(new Map());
  useLayoutEffect(() => {
    const node = viewport.current;
    const previous = anchor.current;
    const current = { resetKey, path: selected, index: selectedIndex };
    const shownBefore = shownRows.current;
    const shown = rendered.flatMap((position): Array<[string, number]> => {
      const item = items[position];
      return item ? [[item.path, position]] : [];
    });
    shownRows.current = new Map(shown);
    if (!node) {
      anchor.current = current;
      return;
    }
    const viewHeight = node.clientHeight || height;
    if (previous?.resetKey !== resetKey) {
      anchor.current = current;
      // A new scope, tag, query or sort is a new list. The open fragment stays
      // open across it, so centre its row; a list without it starts at the top.
      scrollTo(
        node,
        selectedIndex < 0 ? 0 : selectedIndex * rowHeight - (viewHeight - rowHeight) / 2,
      );
      return;
    }
    // A rename passes through renders where the open row is missing from the
    // list; its last place is kept until the row is back. No selection at all
    // (a trash, before the next row is picked) ends the old row's story.
    if (selectedIndex < 0) {
      if (selected === null) anchor.current = current;
      return;
    }
    anchor.current = current;
    // A save or a rename can move the open fragment (Recent order). When its
    // row was in view, keep it at the same place in the viewport instead of
    // letting the list slide past it. A rename gives the row a new path; the
    // old path is then gone from the list, unlike a new selection.
    const moved =
      previous.path === selected ||
      (previous.path !== null && !items.some((item) => item.path === previous.path));
    if (!moved || previous.index < 0 || previous.index === selectedIndex) return;
    const top = node.scrollTop;
    const wasVisible =
      (previous.index + 1) * rowHeight > top && previous.index * rowHeight < top + viewHeight;
    const target = wasVisible
      ? keepInList(
          top + (selectedIndex - previous.index) * rowHeight,
          items.length,
          rowHeight,
          viewHeight,
        )
      : top;
    if (target !== top) scrollTo(node, target);
    else glideReorderedRows(node, shownBefore, shown, rowHeight);
  });
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    // The spacer shrinks with the list; an offset past its end would render an
    // empty window even though matches exist.
    const max = Math.max(0, items.length * rowHeight - height);
    if (node.scrollTop > max) node.scrollTop = max;
    setScrollTop((current) => Math.min(current, max));
  }, [items.length, height, rowHeight]);
  // Clamp the window for the render that happens before the reset effect runs.
  const offset = Math.min(scrollTop, Math.max(0, items.length * rowHeight - height));
  // A viewport of rows on each side: a fast wheel or a scrollbar drag lands
  // on rows that are already there instead of a blank frame.
  const overscan = Math.max(4, Math.ceil(height / rowHeight));
  const start = Math.max(0, Math.floor(offset / rowHeight) - overscan);
  const end = Math.min(items.length, Math.ceil((offset + height) / rowHeight) + overscan);
  const rendered = renderedRows(start, end, selectedIndex);
  // One row is always in the tab order: the selected one, else the first shown.
  const tabStop = selectedIndex >= 0 ? selectedIndex : start;
  const rowAt = (path: string): HTMLButtonElement | null | undefined =>
    viewport.current?.querySelector<HTMLButtonElement>(`[data-path="${CSS.escape(path)}"]`);
  const move = (event: React.KeyboardEvent<HTMLButtonElement>, position: number): void => {
    // A key can arrive before focus follows the last arrow: act on the row the
    // arrows reached, not the one still holding focus.
    const item = items[cursor.current ?? position];
    if (event.key === "Enter" && !event.nativeEvent.isComposing && item) {
      // Without this the key would also click the row.
      event.preventDefault();
      // Enter takes over from a pending arrow: its queued row focus is dropped.
      cursor.current = null;
      enter(item.path);
      return;
    }
    const node = viewport.current;
    const page = Math.floor((node?.clientHeight || height) / rowHeight);
    const from = cursor.current ?? position;
    Option.match(listKeyTarget(event.key, from, items.length, page), {
      onNone: () => undefined,
      onSome: (target) => {
        const next = items[target];
        if (!next) return;
        event.preventDefault();
        cursor.current = target;
        // Keep the row inside the rendered window before focusing it.
        const top = node?.scrollTop ?? scrollTop;
        if (target * rowHeight < top || (target + 1) * rowHeight > top + height) {
          const nextScroll = Math.max(
            0,
            Math.min(target * rowHeight, items.length * rowHeight - height),
          );
          setScrollTop(nextScroll);
          if (node) node.scrollTop = nextScroll;
        }
        select(next.path);
        window.requestAnimationFrame(() => {
          // A later arrow or an Enter has taken over; focus is theirs to place.
          if (cursor.current !== target) return;
          cursor.current = null;
          const row = rowAt(next.path);
          row?.scrollIntoView({ block: "nearest" });
          row?.focus();
        });
      },
    });
  };
  return (
    <div
      className="fragments-results"
      ref={viewport}
      role="listbox"
      aria-labelledby={labelId("results")}
      tabIndex={-1}
      onScroll={(event) => {
        // Render the new window in this frame, not the next one.
        const top = event.currentTarget.scrollTop;
        flushSync(() => setScrollTop(top));
      }}
      onFocus={(event) => {
        // The scroller itself is not a stop: hand focus to a row the user can
        // see, without scrolling the list under the pointer.
        if (event.target !== event.currentTarget) return;
        const node = event.currentTarget;
        const visible = (row: HTMLElement): boolean =>
          row.offsetTop + rowHeight > node.scrollTop &&
          row.offsetTop < node.scrollTop + node.clientHeight;
        const chosen = selected ? rowAt(selected) : null;
        const firstVisible = [...node.querySelectorAll<HTMLElement>(".fragments-result")].find(
          visible,
        );
        (chosen && visible(chosen) ? chosen : (firstVisible ?? chosen))?.focus({
          preventScroll: true,
        });
      }}
    >
      <div style={{ height: items.length * rowHeight, position: "relative" }}>
        {rendered.map((position) => {
          const item = items[position];
          if (!item) return null;
          return (
            <ResultRow
              key={item.path}
              item={item}
              query={query}
              position={position}
              count={items.length}
              idPrefix={idPrefix}
              rowHeight={rowHeight}
              isSelected={position === selectedIndex}
              tabbable={position === tabStop}
              indexing={indexing}
              open={open}
              onKeyDown={move}
            />
          );
        })}
      </div>
    </div>
  );
}

type FragmentTransitions = Map<string, Map<TFile, { item: Fragment; count: number }>>;

interface FragmentMutations {
  app: App;
  library: FragmentLibrary;
  selectedItem: Fragment | undefined;
  save: (notify?: boolean) => Promise<void>;
  setSelected: Dispatch<SetStateAction<string | null>>;
  transitioning: FragmentTransitions;
  view: FragmentsView;
  setTitleSaving: (saving: boolean) => void;
  forgetArrived: (path: string) => void;
}

// A title rename is in flight: the fragment's text waits (keys typed into it
// are kept and applied once the moved note is ready). A refused title needs no
// state of its own: the field reverts to the saved title at once and the alert
// explains the refusal.
function useTitleSaving() {
  const [titleSaving, setTitleSaving] = useState(false);
  return { titleSaving, setTitleSaving };
}

const sameTags = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((tag, index) => tag === b[index]);

function useFragmentMutations({
  app,
  library,
  selectedItem,
  save,
  setSelected,
  transitioning,
  view,
  setTitleSaving,
  forgetArrived,
}: FragmentMutations) {
  const mutations = useRef<Promise<void>>(Promise.resolve());
  const captureFile = (path: string): Result.Result<TFile, Error> => {
    // An external rename moves the file; the mutation addressed to the old path
    // must land on the file that exists now.
    const current = app.vault.getAbstractFileByPath(library.relocation(path) ?? path);
    if (current instanceof TFile) return Result.succeed(current);
    const pending = [...(transitioning.get(path)?.keys() ?? [])].at(-1);
    return pending
      ? Result.succeed(pending)
      : Result.fail(new Error("Snippet is no longer available."));
  };
  const enqueue = (task: () => Promise<void>): Promise<void> => {
    const run = mutations.current.then(task, task);
    mutations.current = run.catch(() => undefined);
    return run;
  };
  const transition = async (
    item: Fragment,
    file: TFile,
    task: () => Promise<void>,
  ): Promise<void> => {
    let files = transitioning.get(item.path);
    if (!files) {
      files = new Map();
      transitioning.set(item.path, files);
    }
    const pending = files.get(file);
    if (pending) pending.count++;
    else files.set(file, { item, count: 1 });
    await enqueue(task).finally(() => {
      const active = files.get(file);
      if (active && --active.count === 0) files.delete(file);
      if (!files.size) transitioning.delete(item.path);
    });
  };
  const selectRelocated = (
    source: string,
    previous: string,
    file: TFile,
    next: string | null,
  ): void => {
    if (next !== null && next !== previous) forgetArrived(next);
    setSelected((current) => {
      if (current !== source && current !== previous) return current;
      const occupant = app.vault.getAbstractFileByPath(current);
      return occupant && occupant !== file ? current : next;
    });
  };
  // Clicks between a mutation and the library re-render all read the same
  // snapshot, so remember the intended value per path; otherwise two fast
  // clicks queue the same write instead of undoing each other.
  const starIntent = useRef(new Map<string, boolean>());
  // The intent only bridges the gap between a click and the library re-reading
  // the write. Once the library reflects it — or the path is gone — the intent
  // must be dropped, or a later external change would be ignored.
  useEffect(() => {
    if (!starIntent.current.size) return;
    const entries = library.entries();
    for (const [path, desired] of starIntent.current) {
      const entry = entries.find((item) => item.path === path);
      if (!entry || entry.starred === desired) starIntent.current.delete(path);
    }
  });
  const toggleStar = async (): Promise<void> => {
    if (!selectedItem) return;
    const source = selectedItem.path;
    const starred = !(starIntent.current.get(source) ?? selectedItem.starred);
    starIntent.current.set(source, starred);
    const result = await attempt(async () => {
      const file = await Result.match(captureFile(source), {
        onFailure: (error) => Promise.reject(error),
        onSuccess: (capturedFile) => Promise.resolve(capturedFile),
      });
      await enqueue(() => library.updateProperties(file.path, { starred }));
    });
    if (Result.isFailure(result)) {
      starIntent.current.delete(source);
      errorNotice(result.failure as Error);
    }
  };
  const updateTags = async (value: string, path?: string): Promise<void> => {
    const source = path ?? selectedItem?.path;
    if (!source) return;
    // Stored the way Obsidian reads tags; repeats collapse so "Work, work"
    // stores one tag and renders one chip.
    const { tags } = normaliseTags(value);
    // Committing the tags the note already has writes nothing: a frontmatter
    // write would reformat the YAML without changing what it says.
    const current = library.entries().find((item) => item.path === source)?.tags;
    if (current && sameTags(current, tags)) return;
    const result = await attempt(async () => {
      const file = await Result.match(captureFile(source), {
        onFailure: (error) => Promise.reject(error),
        onSuccess: (capturedFile) => Promise.resolve(capturedFile),
      });
      await enqueue(() => library.updateProperties(file.path, { tags }));
    });
    if (Result.isFailure(result)) errorNotice(result.failure as Error);
  };
  const rename = async (value: string): Promise<boolean> => {
    if (!selectedItem || value.trim() === selectedItem.title) return false;
    const source = selectedItem.path;
    setTitleSaving(true);
    const result = await attempt(async () => {
      const file = await Result.match(captureFile(source), {
        onFailure: (error) => Promise.reject(error),
        onSuccess: (capturedFile) => Promise.resolve(capturedFile),
      });
      await transition(selectedItem, file, async () => {
        await save(false);
        const previous = file.path;
        const next = await library.renameTitled(previous, value);
        selectRelocated(source, previous, file, next.path);
        // A taken title gets a number; say so instead of renaming silently.
        const note = renameNote(value, next.title);
        if (note !== null) inViewNotice({ text: note, tone: "info" });
      });
      return true;
    });
    setTitleSaving(false);
    if (Result.isFailure(result)) {
      const error = result.failure;
      refusalNotice(error as Error);
      // A failed title write still leaves the file at its new path; keep the
      // editor on it instead of clearing the selection and jumping elsewhere.
      if (error instanceof TitleWriteError) {
        const nextPath = error.nextPath;
        setSelected((current) => (current === source ? nextPath : current));
        return false;
      }
      setSelected((current) =>
        current === source && !library.entries().some((item) => item.path === source)
          ? null
          : current,
      );
      return false;
    }
    return result.success;
  };
  const move = async (value: string, titleDraft?: string): Promise<void> => {
    if (!selectedItem || value === selectedItem.collection) return;
    const source = selectedItem.path;
    const result = await attempt(async () => {
      const file = await Result.match(captureFile(source), {
        onFailure: (error) => Promise.reject(error),
        onSuccess: (capturedFile) => Promise.resolve(capturedFile),
      });
      await transition(selectedItem, file, async () => {
        await save(false);
        let previous = file.path;
        let title = selectedItem.title;
        let wanted = title;
        // The title field commits on blur, but a collection change can move the
        // focus before that blur lands. Persist the visible title here so the
        // move never publishes a stale one.
        const requested = titleDraft?.trim();
        if (requested && requested !== selectedItem.title) {
          const renamed = await library.renameTitled(previous, requested);
          previous = renamed.path;
          title = renamed.title;
          wanted = requested;
        }
        const next = await library.moveTitled(previous, value, title);
        selectRelocated(source, previous, file, next.path);
        // A title the collection already holds gets a number, as a rename does.
        const note = renameNote(wanted, next.title);
        if (note !== null) inViewNotice({ text: note, tone: "info" });
      });
    });
    if (Result.isFailure(result)) {
      const error = result.failure;
      refusalNotice(error as Error);
      if (error instanceof TitleWriteError) {
        const nextPath = error.nextPath;
        setSelected((current) => (current === source ? nextPath : current));
        return;
      }
      setSelected((current) =>
        current === source && !library.entries().some((item) => item.path === source)
          ? null
          : current,
      );
    }
  };
  const trash = async (): Promise<void> => {
    if (!selectedItem || !windowOf(view).confirm(`Move “${selectedItem.title}” to trash?`)) return;
    const source = selectedItem.path;
    const result = await attempt(async () => {
      const file = await Result.match(captureFile(source), {
        onFailure: (error) => Promise.reject(error),
        onSuccess: (capturedFile) => Promise.resolve(capturedFile),
      });
      await enqueue(async () => {
        // Persist the open draft before the file goes away; a failed save
        // aborts the trash rather than silently dropping the edits.
        await save(false);
        const target = file.path;
        await library.trash(target);
        // The trashed row takes its button with it: commit the new selection
        // first, then put focus back into the editor so keyboard users keep
        // their place instead of landing on the document body.
        flushSync(() => selectRelocated(source, target, file, null));
        view.containerEl.ownerDocument
          .querySelector<HTMLInputElement>(".fragments-title-input")
          ?.focus();
      });
    });
    if (Result.isFailure(result)) refusalNotice(result.failure as Error);
  };
  const waitForMutations = useCallback((): Promise<void> => mutations.current, []);
  return { toggleStar, updateTags, rename, move, trash, waitForMutations };
}

function useRestoredState(view: FragmentsView): FragmentsViewState | null {
  // Obsidian restores the serialised state before the first render; plain
  // object views (tests, embeddings) may not implement the hooks.
  const host = view as Partial<Pick<FragmentsView, "readState">>;
  return host.readState?.() ?? null;
}

function usePersistedState(
  view: FragmentsView,
  state: Omit<FragmentsViewState, "scratchOpen">,
): void {
  const { selected, scope, query, tagFilter, sort, mode, mobilePane } = state;
  useEffect(() => {
    const host = view as Partial<Pick<FragmentsView, "rememberState">>;
    host.rememberState?.({ selected, scope, query, tagFilter, sort, mode, mobilePane });
  }, [view, selected, scope, query, tagFilter, sort, mode, mobilePane]);
}

// True once `flag` has stayed on for `ms`: a state that usually resolves within
// a frame must not flash its placeholder. While a fragment is being created,
// the previous editor stays on screen, read-only, until then.
function useDelayedFlag(flag: boolean, ms: number): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!flag) {
      setShown(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShown(true), ms);
    return () => window.clearTimeout(timer);
  }, [flag, ms]);
  return flag && shown;
}

// One polite live region for the whole app reads confirmations such as
// "Copied" and "Saved" without moving focus. A repeat of the same message
// gains a trailing no-break space so it is announced again, and the region
// empties after a few seconds so a later visit does not read stale news.
function useAnnouncer() {
  const [announcement, setAnnouncement] = useState("");
  const announce = useCallback((message: string): void => {
    setAnnouncement((current) => (current === message ? `${message}\u00a0` : message));
  }, []);
  useEffect(() => {
    if (!announcement) return undefined;
    const timer = window.setTimeout(() => setAnnouncement(""), 3_000);
    return () => window.clearTimeout(timer);
  }, [announcement]);
  return { announcement, announce };
}

// Copying confirms on the button that did it and through the live region,
// never through an Obsidian notice; it resolves true once the text is on the
// clipboard of the view's own window.
function useCopyText(view: FragmentsView, announce: (message: string) => void) {
  return useCallback(
    async (text: string): Promise<boolean> => {
      const result = await attempt(() => windowOf(view).navigator.clipboard.writeText(text));
      if (Result.isFailure(result)) {
        errorNotice(result.failure as Error);
        return false;
      }
      announce("Copied");
      return true;
    },
    [view, announce],
  );
}

// A state that switches on for `ms` each time it is triggered, restarting on
// a repeat: an action's confirmation shown on the control itself.
function useTransientFlag(ms: number): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const [token, setToken] = useState(0);
  useEffect(() => {
    if (token === 0) return undefined;
    const timer = window.setTimeout(() => setOn(false), ms);
    return () => window.clearTimeout(timer);
  }, [token, ms]);
  const trigger = useCallback((): void => {
    setOn(true);
    setToken((current) => current + 1);
  }, []);
  return [on, trigger];
}

// A text button whose label briefly reads "Copied". Both labels share one
// grid cell, so the button keeps the width of the longer one.
function CopyLabel({ copied, children }: { copied: boolean; children: string }) {
  return (
    <span className="fragments-copy-label" data-copied={copied ? "true" : undefined}>
      <span aria-hidden={copied || undefined}>{children}</span>
      <span aria-hidden={!copied || undefined}>Copied</span>
    </span>
  );
}

// The tag counts and the filtered list the panes render.
function useListData(
  entries: Fragment[],
  filter: {
    scope: SearchScope;
    tagFilter: string;
    query: string;
    sort: "recent" | "name";
    now: number;
  },
) {
  const { scope, tagFilter, query, sort, now } = filter;
  const tags = useMemo(() => countTags(entries), [entries]);
  // The list's chips count only what the current scope holds; a chip for a tag
  // the scope lacks would filter the list to nothing.
  const scopeTags = useMemo(() => countTags(inScope(entries, scope, now)), [entries, scope, now]);
  const searchIndex = useMemo(() => indexFragments(entries), [entries]);
  const filtered = useMemo(
    () => searchFragments(searchIndex, { scope, tagFilter, query, sort, includeBody: true, now }),
    [searchIndex, scope, tagFilter, query, sort, now],
  );
  return { tags, scopeTags, searchIndex, filtered };
}

type Pane = "nav" | "list" | "editor" | "scratchpad";

// The pane that holds focus. In the single-pane layout, focus outside every
// pane (the top bar, the body) counts as the pane on screen.
const paneOf = (active: Element | null, fallback: Option.Option<Pane>): Option.Option<Pane> => {
  if (active?.closest(".fragments-scratchpad")) return Option.some("scratchpad");
  if (active?.closest(".fragments-sidebar")) return Option.some("nav");
  if (active?.closest(".fragments-list-pane")) return Option.some("list");
  if (active?.closest(".fragments-editor-pane")) return Option.some("editor");
  return fallback;
};

// Each pane's natural target: the navigation's tab stop, the list's open row
// (or its search), the fragment text (or the title in Preview, or the welcome
// button), and the scratchpad's text.
const paneTargets = (container: HTMLElement, pane: Pane): FocusTarget[] => {
  const find =
    (selector: string): FocusTarget =>
    () =>
      container.querySelector<HTMLElement>(selector);
  return Match.value(pane).pipe(
    Match.when("nav", () => [find('.fragments-navigation button[tabindex="0"]')]),
    Match.when("list", () => [
      find('.fragments-result[tabindex="0"]'),
      find("input.fragments-search-input"),
    ]),
    Match.when("editor", () => [
      find("textarea.fragments-editor"),
      find("input.fragments-title-input"),
      find(".fragments-welcome button"),
      find(".fragments-header-search-toggle"),
    ]),
    Match.when("scratchpad", () => [find("textarea.fragments-scratchpad-editor")]),
    Match.exhaustive,
  );
};

// F6 and Shift+F6 move focus to the next or previous pane: navigation, list,
// editor, and the scratchpad while it is open. The single-pane layout shows the
// pane it moves to. A pane whose target cannot take focus is skipped.
function usePaneCycle(
  view: FragmentsView,
  state: {
    narrow: boolean;
    mobilePane: MobilePane;
    setMobilePane: (pane: MobilePane) => void;
    open: boolean;
  },
): (backwards: boolean) => boolean {
  return (backwards: boolean): boolean => {
    if (state.open) return false;
    const container = view.containerEl;
    const panes: Pane[] = ["nav", "list", "editor"];
    if (container.querySelector(".fragments-scratchpad")) panes.push("scratchpad");
    let current = paneOf(
      container.ownerDocument.activeElement,
      state.narrow ? Option.some(state.mobilePane) : Option.none(),
    );
    for (let tries = 0; tries < panes.length; tries++) {
      const target = nextPane(panes, current, backwards);
      if (Option.isNone(target)) return false;
      const pane = target.value;
      if (state.narrow)
        flushSync(() => state.setMobilePane(pane === "scratchpad" ? "editor" : pane));
      if (focusFirst(...paneTargets(container, pane))) return true;
      current = target;
    }
    return true;
  };
}

// Ctrl/Cmd+E acts on the fragment on screen. A key that unmounts the focused
// control (the text, when Preview replaces it) hands focus to the new mode's
// own target: the text in Edit, the pressed Preview button.
function useModeToggle(
  view: FragmentsView,
  mode: "edit" | "preview",
  setMode: (mode: "edit" | "preview") => void,
  state: { open: boolean; editorShown: boolean },
): () => boolean {
  return (): boolean => {
    if (state.open || !state.editorShown) return false;
    const container = view.containerEl;
    const doc = container.ownerDocument;
    const active = doc.activeElement;
    const followed = Boolean(
      active?.matches("textarea.fragments-editor") || active?.closest(".fragments-mode-switch"),
    );
    const next = mode === "edit" ? "preview" : "edit";
    flushSync(() => setMode(next));
    const pressed = (): HTMLElement | null =>
      container.querySelector<HTMLElement>(".fragments-mode-switch [aria-pressed='true']");
    if (followed || focusLost(doc))
      focusFirst(
        () =>
          next === "edit"
            ? container.querySelector<HTMLElement>("textarea.fragments-editor")
            : pressed(),
        pressed,
      );
    return true;
  };
}

// The open fragment follows the list: a new filter, or the fragment vanishing,
// moves the selection to the first fragment shown.
function useAutoSelect({
  library,
  entries,
  filtered,
  filterKey,
  selected,
  setSelected,
  creating,
  transitioning,
}: {
  library: FragmentLibrary;
  entries: Fragment[];
  filtered: Fragment[];
  filterKey: string;
  selected: string | null;
  setSelected: (path: string | null) => void;
  creating: boolean;
  transitioning: RefObject<FragmentTransitions>;
}): void {
  const previousFilter = useRef(filterKey);
  useEffect(() => {
    if (creating) return;
    const filterChanged = previousFilter.current !== filterKey;
    previousFilter.current = filterKey;
    if (selected && filtered.some((item) => item.path === selected)) return;
    // A local rename owns the selection until its title write settles. The
    // vault's rename event can publish the new path with the old title first;
    // following it now would remount the title field and erase the pending edit.
    if (!filterChanged && selected && transitioning.current.has(selected)) return;
    // An external rename moves the file; keep the editor on it.
    const moved = selected ? library.relocation(selected) : undefined;
    const relocationCandidates = filterChanged ? filtered : entries;
    if (moved && relocationCandidates.some((item) => item.path === moved)) {
      setSelected(moved);
      return;
    }
    // The rename event evicts the old row before its draft flush and refresh
    // publish the new one. Keep its place through that indexing gap.
    if (!filterChanged && moved && library.contains(moved)) return;
    // Entries also change when the user acts on the open fragment (star, tag,
    // body edit). Keep the editor on a fragment that still exists instead of
    // diverting the next keystrokes into a different note; only a filter change
    // or a vanished fragment may move the selection.
    if (!filterChanged && selected && entries.some((item) => item.path === selected)) return;
    setSelected(filtered[0]?.path ?? null);
  }, [selected, entries, filtered, filterKey, creating, library, setSelected, transitioning]);
}

// Creating a snippet opens it in Edit, in the current collection, with the
// list's filters cleared so the new row is shown.
function useCreateFragment({
  library,
  scope,
  waitForMutations,
  creationPending,
  setCreating,
  setCreationRevision,
  setScope,
  setQuery,
  setTagFilter,
  setSelected,
  setMode,
  setMobilePane,
  setDialog,
  forgetArrived,
}: {
  library: FragmentLibrary;
  scope: SearchScope;
  waitForMutations: () => Promise<void>;
  creationPending: RefObject<boolean>;
  setCreating: (creating: boolean) => void;
  setCreationRevision: Dispatch<SetStateAction<number>>;
  setScope: (scope: SearchScope) => void;
  setQuery: (query: string) => void;
  setTagFilter: (tag: string) => void;
  setSelected: (path: string | null) => void;
  setMode: (mode: "edit" | "preview") => void;
  setMobilePane: (pane: MobilePane) => void;
  setDialog: (dialog: Dialog) => void;
  forgetArrived: (path: string) => void;
}) {
  // A snippet created with a title opens on its text; an untitled one on its
  // title, ready to name.
  const creationFocus = useRef<"title" | "text">("title");
  const createFragment = useCallback(
    async (title?: string) => {
      if (creationPending.current) return;
      creationPending.current = true;
      setCreating(true);
      await (async () => {
        const result = await attempt(async () => {
          await waitForMutations();
          const collection = scope.kind === "collection" ? scope.value : "";
          const path = await library.create(collection, title);
          forgetArrived(path);
          creationFocus.current = title === undefined ? "title" : "text";
          setCreationRevision((current) => current + 1);
          setScope(scope.kind === "collection" ? scope : { kind: "all" });
          setQuery("");
          setTagFilter("");
          setSelected(path);
          setMode("edit");
          setMobilePane("editor");
          setDialog(null);
        });
        if (Result.isFailure(result)) errorNotice(result.failure as Error);
      })().finally(() => {
        creationPending.current = false;
        setCreating(false);
      });
    },
    [
      library,
      scope,
      waitForMutations,
      creationPending,
      setCreating,
      setCreationRevision,
      setScope,
      setQuery,
      setTagFilter,
      setSelected,
      setMode,
      setMobilePane,
      setDialog,
      forgetArrived,
    ],
  );
  return { createFragment, creationFocus };
}

// A collection folder renamed outside Fragments takes the list's scope with it;
// one deleted or moved out of the library hands the scope to its nearest
// surviving parent, else All snippets. The query and tag filter stay, as with
// "Search all snippets". Focus elsewhere stays put; focus on the empty list's
// buttons, which the new scope can take away, moves to the list.
function useCollectionScopeKept(
  view: FragmentsView,
  library: FragmentLibrary,
  scope: SearchScope,
  setScope: Dispatch<SetStateAction<SearchScope>>,
): void {
  const collections = library.collections();
  const folderExists = library.folderExists();
  const seen = useRef(collections);
  const listFocusOwed = useRef(false);
  useEffect(
    () =>
      library.onCollectionMoved((from, to) =>
        setScope((current) =>
          current.kind === "collection" && current.value !== undefined
            ? Option.match(movedCollection(current.value, from, to), {
                onNone: () => current,
                onSome: (value): SearchScope => ({ kind: "collection", value }),
              })
            : current,
        ),
      ),
    [library, setScope],
  );
  useEffect(() => {
    // While the library folder itself is missing (deleted, or renamed and not
    // yet re-read) no collection can be told apart from a vanished one.
    if (!folderExists) return;
    // A collection whose folder is mid-move is announced once applied.
    if (scope.kind === "collection" && library.movePending(scope.value ?? "")) return;
    const previous = seen.current;
    seen.current = collections;
    Option.match(vanishedCollection(scope, previous, collections), {
      onNone: () => undefined,
      onSome: (name) => {
        const active = view.containerEl.ownerDocument.activeElement;
        listFocusOwed.current = Boolean(active?.closest(".fragments-empty"));
        setScope(survivingScope(name, collections));
      },
    });
  }, [view, library, collections, folderExists, scope, setScope]);
  useEffect(() => {
    if (!listFocusOwed.current) return;
    listFocusOwed.current = false;
    const container = view.containerEl;
    if (focusLost(container.ownerDocument)) focusFirst(...paneTargets(container, "list"));
  }, [view, scope]);
}

function useController({ plugin, view, handle }: Props) {
  const library = plugin.library;
  const { entries, now } = useEntries(library);
  const restored = useRestoredState(view);
  const [scope, setScope] = useState<SearchScope>(restored?.scope ?? { kind: "all" });
  const [selected, setSelected] = useState<string | null>(restored?.selected ?? null);
  const [creationRevision, setCreationRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const showCreating = useDelayedFlag(creating, 300);
  const creationPending = useRef(false);
  const transitioning = useRef<FragmentTransitions>(new Map());
  const [query, setQuery] = useState(restored?.query ?? "");
  const [tagFilter, setTagFilter] = useState(restored?.tagFilter ?? "");
  const [sort, setSort] = useState<"recent" | "name">(restored?.sort ?? "recent");
  const [mode, setMode] = useState<"edit" | "preview">(restored?.mode ?? "edit");
  const { dialog, setDialog, dialogReturn, newCollection, setNewCollection, ...collectionForm } =
    useDialogState(library, setScope, setTagFilter, setQuery);
  const [mobilePane, setMobilePane] = useState<MobilePane>(restored?.mobilePane ?? "list");
  const narrow = useNarrowLayout(view);
  // Keep the serialised state current so a workspace restore sees the last view.
  usePersistedState(view, { selected, scope, query, tagFilter, sort, mode, mobilePane });
  const { selectedItem, noteKey } = useOpenNote(library, entries, selected, transitioning);
  const draftState = useDraft(library, selectedItem?.path ?? null, creationRevision);
  const { announcement, announce } = useAnnouncer();
  const { body, draft, dirty, ready: draftReady, save, edit } = draftState;
  const { recovered, dismissRecovered } = draftState;
  const titleState = useTitleSaving();
  const { toggleStar, updateTags, rename, move, trash, waitForMutations } = useFragmentMutations({
    app: plugin.app,
    library,
    selectedItem,
    save,
    setSelected,
    transitioning: transitioning.current,
    view,
    setTitleSaving: titleState.setTitleSaving,
    forgetArrived: draftState.forgetArrived,
  });
  useCollectionScopeKept(view, library, scope, setScope);
  const { tags, scopeTags, searchIndex, filtered } = useListData(entries, {
    scope,
    tagFilter,
    query,
    sort,
    now,
  });

  useAutoSelect({
    library,
    entries,
    filtered,
    filterKey: JSON.stringify([scope, tagFilter, query, sort]),
    selected,
    setSelected,
    creating,
    transitioning,
  });

  const { createFragment, creationFocus } = useCreateFragment({
    library,
    scope,
    waitForMutations,
    creationPending,
    setCreating,
    setCreationRevision,
    setScope,
    setQuery,
    setTagFilter,
    setSelected,
    setMode,
    setMobilePane,
    setDialog,
    forgetArrived: draftState.forgetArrived,
  });

  useEffect(() => {
    handle({
      createFragment,
      openPalette: () => setDialog("palette"),
      saveDraft: () => save(false),
    });
    return () => handle(null);
  }, [createFragment, handle, save]);

  const toggleMode = useModeToggle(view, mode, setMode, {
    open: Boolean(dialog),
    editorShown: Boolean(selectedItem) && !showCreating && (!narrow || mobilePane === "editor"),
  });
  const panes = { narrow, mobilePane, setMobilePane, open: Boolean(dialog) };
  const headerSearch = useHeaderSearch(view, panes);
  useKeyboard(view, save, setDialog, {
    toggleMode,
    cyclePane: usePaneCycle(view, panes),
    openSearch: headerSearch.openSearch,
  });

  // Keep the query and tag, drop the scope: "search all snippets".
  const searchAllScopes = (): void => setScope({ kind: "all" });
  const selectScope = (next: SearchScope): void => {
    setScope(next);
    setTagFilter("");
    setQuery("");
    setMobilePane("list");
  };
  // Selection only: keyboard browsing in a single-pane layout stays in the list.
  const preview = (path: string): void => setSelected(path);
  const choose = (path: string): void => {
    setSelected(path);
    setMobilePane("editor");
  };
  // The auto-select effect keeps a selection when the filter did not change,
  // so a pick from a global picker no longer needs to discard the list's
  // scope, tag filter or query.
  const chooseGlobal = choose;
  const copyText = useCopyText(view, announce);
  // Nothing has loaded yet: writing now would replace the clipboard with "".
  const copy = (): Promise<boolean> => (draftReady ? copyText(draft) : Promise.resolve(false));

  const palette = usePalette({
    dialog,
    dialogReturn,
    entries,
    chooseGlobal,
    createFragment,
    setDialog,
  });
  const { paletteQuery, setPaletteQuery, paletteIndex, setPaletteIndex } = palette;
  const { paletteItems, choosePalette, newTitle } = palette;
  useDialogStateReset(
    dialog,
    setPaletteQuery,
    setPaletteIndex,
    setNewCollection,
    collectionForm.resetCollectionError,
  );

  return {
    plugin,
    view,
    library,
    entries,
    scope,
    selected,
    creationRevision,
    creationFocus,
    creating,
    query,
    tagFilter,
    sort,
    mode,
    dialog,
    dialogReturn,
    paletteQuery,
    paletteIndex,
    newCollection,
    mobilePane,
    narrow,
    shortcut: SHORTCUT,
    now,
    showCreating,
    selectedItem: showCreating ? undefined : selectedItem,
    noteKey,
    body,
    draft,
    dirty,
    draftReady,
    recovered,
    dismissRecovered,
    readFailed: draftState.readFailed,
    retryRead: draftState.retryRead,
    conflicted: draftState.conflicted,
    savedTick: draftState.savedTick,
    loadFileVersion: draftState.loadFileVersion,
    tags,
    scopeTags,
    filtered,
    searchIndex,
    createFragment,
    setDialog,
    setMobilePane,
    selectScope,
    searchAllScopes,
    preview,
    choose,
    chooseGlobal,
    setQuery,
    setTagFilter,
    setSort,
    setMode,
    copy,
    copyText,
    announcement,
    announce,
    toggleStar,
    updateTags,
    rename,
    move,
    trash,
    ...titleState,
    ...headerSearch,
    edit,
    save,
    paletteItems,
    choosePalette,
    newTitle,
    setPaletteQuery,
    setPaletteIndex,
    setNewCollection,
    ...collectionForm,
  };
}

/** Where focus lands when a dialog closes: the fragment text, a new collection's row, or (null) the opener. */
type DialogReturn = "editor" | { collection: string } | null;

// The palette command that creates a snippet; its label is also matched.
const NEW_SNIPPET_COMMAND = "New snippet";

function usePalette({
  dialog,
  dialogReturn,
  entries,
  chooseGlobal,
  createFragment,
  setDialog,
}: {
  dialog: Dialog;
  dialogReturn: RefObject<DialogReturn>;
  entries: Fragment[];
  chooseGlobal: (path: string) => void;
  createFragment: (title?: string) => Promise<void>;
  setDialog: (dialog: Dialog) => void;
}) {
  const [paletteQuery, setPaletteQuery] = useState("");
  // The option the arrows or the pointer moved to. Until then (null) Enter
  // picks the query's best match, which can be the command after the snippets.
  const [movedIndex, setPaletteIndex] = useState<number | null>(null);
  // The palette's own result list: nothing else renders it, so it is only
  // built while the dialog is open.
  const paletteItems = dialog === "palette" ? paletteMatches(entries, paletteQuery) : [];
  // A query that names no snippet offers to create one with that title.
  const newTitle =
    dialog === "palette"
      ? paletteNewTitle(entries, paletteQuery, NEW_SNIPPET_COMMAND)
      : Option.none<string>();
  const paletteIndex = Math.min(
    movedIndex ??
      paletteStart(paletteItems, paletteQuery, NEW_SNIPPET_COMMAND, Option.isSome(newTitle)),
    paletteItems.length,
  );
  const choosePalette = (index: number): void => {
    const item = paletteItems[index];
    if (item) {
      // The palette lists the whole library, so a pick must cross the active
      // filter the same way the header search does; otherwise the auto-select
      // effect replaces the pick with the first fragment still in scope.
      chooseGlobal(item.path);
      dialogReturn.current = "editor";
      setDialog(null);
      return;
    }
    if (index === paletteItems.length) void createFragment(Option.getOrUndefined(newTitle));
  };
  return {
    newTitle,
    paletteQuery,
    setPaletteQuery,
    paletteIndex,
    setPaletteIndex,
    paletteItems,
    choosePalette,
  };
}

type Controller = ReturnType<typeof useController>;
const AppContext = createContext<Controller | null>(null);

// Names for regions and fields that have no visible label. Obsidian turns
// every aria-label into a hover tooltip, so these elements point at hidden
// text with aria-labelledby instead; aria-label stays on icon-only buttons.
// A button whose tooltip shows its shortcut keeps that in aria-label for the
// tooltip and takes its name from hidden text here (aria-labelledby wins), so
// the shortcut is announced once, from aria-keyshortcuts.
const hiddenLabels = {
  results: "Snippets",
  list: "Snippet list",
  search: "Search snippets",
  filter: "Filter by tag",
  nav: "Fragments navigation",
  title: "Snippet title",
  text: "Snippet text",
  language: "Language",
  collection: "Collection",
  tags: "Edit tags",
  recovered: "Recovered draft",
  scratchpad: "Scratchpad",
  scratchpadText: "Scratchpad text",
  globalSearch: "Search all snippets by title or tag",
  globalResults: "Snippet search results",
  mode: "View mode",
  palette: "Command palette",
  editMode: "Edit snippet",
  previewMode: "Preview snippet",
  searchToggle: "Search all snippets",
} as const;
type HiddenLabel = keyof typeof hiddenLabels;
const LabelContext = createContext("fragments-label");
const useLabelId = (): ((name: HiddenLabel) => string) => {
  const prefix = useContext(LabelContext);
  return (name) => `${prefix}-${name}`;
};
function HiddenLabels({ prefix }: { prefix: string }) {
  return (
    <div hidden>
      {Object.entries(hiddenLabels).map(([name, text]) => (
        <span key={name} id={`${prefix}-${name}`}>
          {text}
        </span>
      ))}
    </div>
  );
}
// The library's revision signal re-reads the fragment list for the controller.
function useEntries(library: FragmentLibrary) {
  const revision = useSyncExternalStore(library.subscribe, library.snapshot);
  const now = useNow();
  return { entries: useMemo(() => library.entries(), [library, revision]), now };
}

// The fragment being edited may sit behind a pending transition (a rename or
// move already queued): fall back to the item carried by that transition.
function pickSelected(
  entries: Fragment[],
  selected: string | null,
  transitioning: FragmentTransitions,
): Fragment | undefined {
  return (
    entries.find((item) => item.path === selected) ??
    (selected ? [...(transitioning.get(selected)?.values() ?? [])].at(-1)?.item : undefined)
  );
}

// An external rename or move of the open note, or of a folder above it, evicts
// its row before the note is indexed under the new path. The note has not
// gone: the last item shown stays on screen through that gap, so the editor,
// its draft and focus stay put instead of reacting to a removal. A move out of
// the library, or a note whose file is gone, is a removal. `noteKey` names the
// note across such moves, so fields keyed by it are not remounted (and do not
// lose focus) when only its path changed.
function useOpenNote(
  library: FragmentLibrary,
  entries: Fragment[],
  selected: string | null,
  transitioning: RefObject<FragmentTransitions>,
) {
  const shown = useRef<{ item: Fragment | undefined; path: string | null; key: string | null }>({
    item: undefined,
    path: null,
    key: null,
  });
  const found = pickSelected(entries, selected, transitioning.current);
  const last = shown.current;
  const moved = selected ? library.relocation(selected) : undefined;
  const kept =
    found ??
    (last.item &&
    selected !== null &&
    last.item.path === selected &&
    moved !== undefined &&
    library.contains(moved) &&
    library.fileAt(selected) !== undefined
      ? last.item
      : undefined);
  const followed =
    last.path !== null && selected !== null && library.relocation(last.path) === selected;
  const noteKey = last.path === selected || followed ? last.key : selected;
  useEffect(() => {
    shown.current = { item: kept, path: selected, key: noteKey };
  });
  return { selectedItem: kept, noteKey };
}

// The dialog's Enter key and a click can submit twice before the first
// createCollection resolves; only the first request may create the folder.
// Reopening a dialog must start from a clean slate: a palette query or an
// abandoned collection name from last time would otherwise reappear.
function useDialogStateReset(
  dialog: Dialog,
  setPaletteQuery: (value: string) => void,
  setPaletteIndex: (value: number | null) => void,
  setNewCollection: (value: string) => void,
  resetCollectionError: () => void,
): void {
  useEffect(() => {
    if (dialog === "palette") {
      setPaletteQuery("");
      setPaletteIndex(null);
    }
    // The collection form is cleared as it closes: a refusal left over from
    // the last session would pull focus into the reopened field before the
    // dialog records its opener.
    if (dialog !== "collection") {
      setNewCollection("");
      resetCollectionError();
    }
  }, [dialog, resetCollectionError, setNewCollection, setPaletteIndex, setPaletteQuery]);
}

function useDialogState(
  library: FragmentLibrary,
  setScope: (scope: SearchScope) => void,
  setTagFilter: (tag: string) => void,
  setQuery: (query: string) => void,
) {
  // A new collection becomes the scope. The pane stays put: in the single-pane
  // layout the navigation, which holds its row, stays on screen.
  const openCollection = useCallback(
    (name: string): void => {
      setScope({ kind: "collection", value: name });
      setTagFilter("");
      setQuery("");
    },
    [setScope, setTagFilter, setQuery],
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  // Where focus goes when the open dialog closes; null returns it to the opener.
  const dialogReturn = useRef<DialogReturn>(null);
  const [newCollection, setNewCollection] = useState("");
  const form = useCollectionCreate(
    library,
    setNewCollection,
    setDialog,
    dialogReturn,
    openCollection,
  );
  return { dialog, setDialog, dialogReturn, newCollection, setNewCollection, ...form };
}

function useCollectionCreate(
  library: FragmentLibrary,
  setNewCollection: (value: string) => void,
  setDialog: (value: Dialog) => void,
  dialogReturn: RefObject<DialogReturn>,
  openCollection: (name: string) => void,
) {
  const [collectionPending, setCollectionPending] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const busy = useRef(false);
  const resetCollectionError = useCallback((): void => setCollectionError(null), []);
  const createCollection = async (name: string): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setCollectionPending(true);
    setCollectionError(null);
    await (async () => {
      const result = await attempt(async () => {
        const created = await library.createCollection(name);
        // The list switches to the new collection and its row takes focus,
        // so the result is visible and ready for a first snippet.
        openCollection(created);
        dialogReturn.current = { collection: created };
        setNewCollection("");
        setDialog(null);
      });
      if (Result.isFailure(result)) {
        const error = result.failure;
        setCollectionError(errorText(error));
      }
    })().finally(() => {
      busy.current = false;
      setCollectionPending(false);
    });
  };
  return { createCollection, collectionPending, collectionError, resetCollectionError };
}

function useAppContext(): Controller {
  return Option.getOrThrowWith(
    Option.fromNullishOr(useContext(AppContext)),
    () => new Error("Fragments app context is missing."),
  );
}

// The widest leaf that shows one pane at a time. styles.css uses the same value
// (`@media (max-width: 800px)`); keep the two equal, or focus handling and the
// visible layout disagree at the boundary.
const SINGLE_PANE_MAX_WIDTH = 800;

// The pane layout follows the leaf's own width: a Fragments tab in a narrow
// sidebar must collapse even when the window is wide.
function useNarrowLayout(view: FragmentsView): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const node = view.containerEl;
    const update = (width: number): void => setNarrow(width > 0 && width <= SINGLE_PANE_MAX_WIDTH);
    update(node.clientWidth);
    const observer = new (observerFor(node))((entries) => {
      const entry = entries[0];
      if (entry) update(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [view]);
  return narrow;
}

// When only the active pane is displayed the pane that held focus is hidden,
// so focus would fall to the document body.
function usePaneFocus(pane: "nav" | "list" | "editor", view: FragmentsView, narrow: boolean): void {
  const previous = useRef(pane);
  useEffect(() => {
    if (previous.current === pane) return;
    previous.current = pane;
    if (!narrow) return;
    // The navigation reopens on the current scope's row, not at the top.
    if (pane === "nav")
      view.containerEl
        .querySelector<HTMLElement>('.fragments-navigation [aria-current="page"]')
        ?.scrollIntoView?.({ block: "nearest" });
    // A control in the newly shown pane already has focus (a palette pick moved
    // it to the fragment text); keep it there.
    const shown = view.containerEl.querySelector(
      pane === "nav" ? ".fragments-sidebar" : `.fragments-${pane}-pane`,
    );
    const active = view.containerEl.ownerDocument.activeElement;
    if (active && shown?.contains(active)) return;
    const element =
      pane === "list"
        ? (view.containerEl.querySelector<HTMLElement>(".fragments-result.is-selected") ??
          view.containerEl.querySelector<HTMLElement>("input.fragments-search-input"))
        : view.containerEl.querySelector<HTMLElement>(
            pane === "nav"
              ? '.fragments-navigation button[tabindex="0"]'
              : "input.fragments-title-input",
          );
    element?.focus();
  }, [pane, view, narrow]);
}

// Fields where Escape belongs to the text (cancelling an edit or a suggestion).
const isTextEntry = (target: EventTarget): boolean =>
  isElement(target) &&
  (target.matches("input, textarea, select") || (target as HTMLElement).isContentEditable);

export function AppShell(props: Props) {
  useSyncExternalStore(props.plugin.subscribeSettings, props.plugin.settingsSnapshot);
  const controller = useController(props);
  const { narrow } = controller;
  const toast = useInViewMessages();
  const labelPrefix = useId();
  usePaneFocus(controller.mobilePane, props.view, narrow);
  const style = {
    "--frag-snippet-font": snippetFontFamily(controller.plugin.settings),
  } as CSSProperties;
  return (
    <AppContext.Provider value={controller}>
      <ToastContext.Provider value={toast}>
        <LabelContext.Provider value={labelPrefix}>
          <div
            className="fragments-app"
            style={style}
            data-narrow={narrow ? "true" : undefined}
            onKeyDown={(event) => {
              // Escape steps back to the list in a single-pane layout: from the
              // navigation, and from the editor when it would not cancel typing.
              const { mobilePane, dialog, setMobilePane } = controller;
              if (event.key !== "Escape" || !narrow || dialog || event.defaultPrevented) return;
              if (mobilePane === "list") return;
              if (mobilePane === "editor" && isTextEntry(event.target)) return;
              setMobilePane("list");
            }}
          >
            <MobileBar />
            <SidebarPane />
            <ListPane />
            <EditorPane />
            <Dialogs />
            {!toastInEditor(controller) && <InViewToast placement="app" />}
            <span className="fragments-sr-only" role="status" aria-live="polite">
              {controller.announcement}
            </span>
            <HiddenLabels prefix={labelPrefix} />
          </div>
        </LabelContext.Provider>
      </ToastContext.Provider>
    </AppContext.Provider>
  );
}

function MobileBar() {
  const { mobilePane, setMobilePane, createFragment, setDialog, shortcut, openSearch } =
    useAppContext();
  const labelId = useLabelId();
  return (
    <>
      <div className="fragments-mobile-bar">
        <button
          aria-label="Open navigation"
          aria-expanded={mobilePane === "nav"}
          onClick={() => setMobilePane(mobilePane === "nav" ? "list" : "nav")}
        >
          <Menu size={16} />
        </button>
        <span>Fragments</span>
        <div className="fragments-mobile-actions">
          {/* The sidebar's brand row, which holds the palette button in the
              wide layout, is hidden here; a touch user still needs a way in. */}
          <button
            aria-label={`Command palette (${shortcut})`}
            aria-labelledby={labelId("palette")}
            aria-keyshortcuts={Platform.isMacOS ? "Meta+K" : "Control+K"}
            onClick={() => setDialog("palette")}
          >
            <SquareTerminal size={16} />
          </button>
          {/* The editor pane shows the global search itself. */}
          {mobilePane !== "editor" && (
            <button
              aria-label="Search all snippets"
              onClick={(event) => openSearch(event.currentTarget)}
            >
              <Search size={16} />
            </button>
          )}
          <button aria-label="New snippet" onClick={() => void createFragment()}>
            <Plus size={16} />
          </button>
        </div>
      </div>
    </>
  );
}

// The navigation is one tab stop: the current scope's row (or All snippets when
// that row is not shown). Arrow keys, Home and End move between its controls.
const moveInGroup = (event: React.KeyboardEvent<HTMLElement>): void => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
  const position = controls.findIndex((control) => control === event.target);
  if (position < 0) return;
  const key =
    event.key === "ArrowRight" ? "ArrowDown" : event.key === "ArrowLeft" ? "ArrowUp" : event.key;
  if (key === "PageDown" || key === "PageUp") return;
  Option.match(listKeyTarget(key, position, controls.length, 1), {
    onNone: () => undefined,
    onSome: (target) => {
      event.preventDefault();
      controls[target]?.focus();
    },
  });
};

// The sidebar lists this many tags before a "Show more" row.
const SIDEBAR_TAGS = 20;

// A label cut off by the sidebar's width shows its full text on hover.
const titleIfTruncated = (event: React.MouseEvent<HTMLElement>): void => {
  const label = event.currentTarget;
  if (label.scrollWidth > label.clientWidth) label.title = label.textContent ?? "";
  else label.removeAttribute("title");
};

function SidebarTags({
  tags,
  scope,
  selectScope,
  stop,
}: {
  tags: [string, number][];
  scope: SearchScope;
  selectScope: (scope: SearchScope) => void;
  stop: (current: boolean) => number;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = tags.length - SIDEBAR_TAGS;
  const shown = expanded ? tags : tags.slice(0, SIDEBAR_TAGS);
  // The current tag scope stays visible while the rest is folded away.
  const active = scope.kind === "tag" ? tags.findIndex(([tag]) => tag === scope.value) : -1;
  if (!expanded && active >= SIDEBAR_TAGS) shown.push(tags[active]);
  return (
    <>
      {shown.map(([tag, count]) => (
        <button
          key={tag}
          className={scope.kind === "tag" && scope.value === tag ? "active" : ""}
          aria-current={scope.kind === "tag" && scope.value === tag ? "page" : undefined}
          tabIndex={stop(scope.kind === "tag" && scope.value === tag)}
          onClick={() => selectScope({ kind: "tag", value: tag })}
        >
          <Tag size={14} />
          <span dir="auto" onMouseEnter={titleIfTruncated}>
            #{tag}
          </span>
          <small>{count.toLocaleString()}</small>
        </button>
      ))}
      {hidden > 0 && (
        <button
          className="fragments-more"
          aria-expanded={expanded}
          tabIndex={-1}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          <span>{expanded ? "Show fewer" : `Show ${hidden} more`}</span>
        </button>
      )}
    </>
  );
}

// A collection row that leaves the sidebar while focused (its folder deleted or
// renamed outside Fragments) would drop focus to <body>. Focus moves to the
// navigation's tab stop instead: the current scope's row, or All snippets. If
// the scope has yet to settle on a listed row, focus follows the tab stop to
// that row once it has, unless the user has moved it meanwhile.
function useRowFocusKept(view: FragmentsView, settled: boolean) {
  const row = useRef<HTMLElement | null>(null);
  const held = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const container = view.containerEl;
    const doc = container.ownerDocument;
    const stop: FocusTarget = () =>
      container.querySelector<HTMLElement>('.fragments-navigation button[tabindex="0"]');
    const element = row.current;
    if (element && !element.isConnected) {
      row.current = null;
      if (!focusLost(doc) || !focusFirst(stop)) return;
      held.current = settled ? null : (stop() ?? null);
      return;
    }
    const was = held.current;
    if (!was || !settled) return;
    held.current = null;
    if (doc.activeElement === was && stop() !== was) focusFirst(stop);
  });
  return {
    onFocus: (event: React.FocusEvent<HTMLElement>): void => {
      const target = event.target;
      row.current = target.dataset.collection === undefined ? null : target;
      if (target !== held.current) held.current = null;
    },
    onBlur: (event: React.FocusEvent<HTMLElement>): void => {
      // A row removed while focused keeps its claim; a real blur gives it up.
      if (!event.target.isConnected) return;
      if (!isNode(event.relatedTarget) || !event.currentTarget.contains(event.relatedTarget))
        row.current = null;
    },
  };
}

function SidebarPane() {
  const labelId = useLabelId();
  const rowIds = useId();
  const {
    mobilePane,
    shortcut,
    setDialog,
    createFragment,
    creating,
    scope,
    selectScope,
    entries,
    now,
    library,
    tags,
    plugin,
    view,
  } = useAppContext();
  const collections = library.collections();
  const shown =
    scope.kind === "collection"
      ? collections.includes(scope.value ?? "")
      : scope.kind === "tag"
        ? tags.some(([tag]) => tag === scope.value)
        : true;
  const rowFocus = useRowFocusKept(view, shown);
  const stop = (current: boolean, all = false): number => ((shown ? current : all) ? 0 : -1);
  return (
    <>
      <aside className={`fragments-sidebar ${mobilePane === "nav" ? "mobile-active" : ""}`}>
        <header className="fragments-brand">
          <div>
            <span className="fragments-brand-mark">F</span>
            <strong>Fragments</strong>
          </div>
          <button
            aria-label={`Command palette (${shortcut})`}
            aria-labelledby={labelId("palette")}
            aria-keyshortcuts={Platform.isMacOS ? "Meta+K" : "Control+K"}
            onClick={() => setDialog("palette")}
          >
            <Search size={14} aria-hidden="true" />
            <kbd>{shortcut}</kbd>
          </button>
        </header>
        <button
          className="fragments-primary fragments-new"
          aria-disabled={creating}
          onClick={() => void createFragment()}
        >
          <Plus size={16} /> New snippet
        </button>
        <nav
          className="fragments-navigation"
          aria-labelledby={labelId("nav")}
          onKeyDown={moveInGroup}
          onFocus={rowFocus.onFocus}
          onBlur={rowFocus.onBlur}
        >
          <h2 className="fragments-section-label">Quick access</h2>
          <button
            className={scope.kind === "all" ? "active" : ""}
            aria-current={scope.kind === "all" ? "page" : undefined}
            tabIndex={stop(scope.kind === "all", true)}
            onClick={() => selectScope({ kind: "all" })}
          >
            <Blocks size={14} />
            <span>All snippets</span>
            <small>{entries.length.toLocaleString()}</small>
          </button>
          <button
            className={scope.kind === "starred" ? "active" : ""}
            aria-current={scope.kind === "starred" ? "page" : undefined}
            tabIndex={stop(scope.kind === "starred")}
            onClick={() => selectScope({ kind: "starred" })}
          >
            <Star size={14} />
            <span>Starred</span>
            <small>{entries.filter((item) => item.starred).length.toLocaleString()}</small>
          </button>
          <button
            className={scope.kind === "recent" ? "active" : ""}
            aria-current={scope.kind === "recent" ? "page" : undefined}
            tabIndex={stop(scope.kind === "recent")}
            onClick={() => selectScope({ kind: "recent" })}
          >
            <Clock3 size={14} />
            <span>Recent</span>
            <small>
              {entries
                .filter((item) => now - item.modified <= 30 * 86400000)
                .length.toLocaleString()}
            </small>
          </button>
          <div className="fragments-section-heading">
            <h2 className="fragments-section-label">Collections</h2>
            <button
              aria-label="New collection"
              tabIndex={-1}
              onClick={() => setDialog("collection")}
            >
              <Plus size={14} />
            </button>
          </div>
          {collections.map((collection, index) => (
            <button
              key={collection}
              data-collection={collection}
              title={collection.includes("/") ? collection : undefined}
              aria-labelledby={
                collection.includes("/")
                  ? `${rowIds}-path-${index} ${rowIds}-count-${index}`
                  : undefined
              }
              style={{ "--frag-depth": collection.split("/").length - 1 } as React.CSSProperties}
              className={scope.kind === "collection" && scope.value === collection ? "active" : ""}
              aria-current={
                scope.kind === "collection" && scope.value === collection ? "page" : undefined
              }
              tabIndex={stop(scope.kind === "collection" && scope.value === collection)}
              onClick={() => selectScope({ kind: "collection", value: collection })}
            >
              <Folder size={14} />
              {/* A nested collection shows its own name, indented under its
                  parent; the full path stays in its name and tooltip. */}
              {collection.includes("/") && (
                <span id={`${rowIds}-path-${index}`} hidden>
                  {collection}
                </span>
              )}
              <span dir="auto">{collection.slice(collection.lastIndexOf("/") + 1)}</span>
              <small id={`${rowIds}-count-${index}`}>
                {entries
                  .filter(
                    (item) =>
                      item.collection === collection ||
                      item.collection.startsWith(`${collection}/`),
                  )
                  .length.toLocaleString()}
              </small>
            </button>
          ))}
          <div className="fragments-section-heading">
            <h2 className="fragments-section-label">Tags</h2>
          </div>
          <SidebarTags tags={tags} scope={scope} selectScope={selectScope} stop={stop} />
        </nav>
        {/* One line, the height of the editor footer; the full names are in
            the tooltip. */}
        <footer className="fragments-sidebar-footer">
          <span
            className="fragments-library-location"
            title={`Vault: ${plugin.app.vault.getName()}\nFolder: ${library.folder()}`}
          >
            <span className="fragments-vault-name">{plugin.app.vault.getName()}</span>
            <span className="fragments-library-folder"> · /{library.folder()}</span>
          </span>
          {!library.folderExists() && (
            <span className="fragments-folder-missing" role="alert">
              Configured folder not found
            </span>
          )}
        </footer>
      </aside>
    </>
  );
}

// The chip row scrolls sideways without a scrollbar: a vertical mouse wheel
// scrolls it, faded edges show that more chips sit past either end, and the
// pressed chip is kept in view.
const markOverflow = (node: HTMLElement): void => {
  const max = node.scrollWidth - node.clientWidth;
  node.toggleAttribute("data-overflow-start", node.scrollLeft > 1);
  node.toggleAttribute("data-overflow-end", node.scrollLeft < max - 1);
};

function useScrollableRow(shown: boolean, active: string, content: string) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = row.current;
    if (!node) return undefined;
    const mark = (): void => markOverflow(node);
    const wheel = (event: WheelEvent): void => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (node.scrollWidth <= node.clientWidth) return;
      // Wheel lines and pages arrive as small numbers; scale them to pixels.
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1;
      event.preventDefault();
      node.scrollLeft += event.deltaY * unit;
    };
    const observer = new (observerFor(node))(mark);
    observer.observe(node);
    node.addEventListener("scroll", mark, { passive: true });
    node.addEventListener("wheel", wheel, { passive: false });
    mark();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", mark);
      node.removeEventListener("wheel", wheel);
    };
  }, [shown]);
  // A new set of chips (another scope) can overflow a row whose width did not
  // change, which neither the observer nor a scroll reports.
  useEffect(() => {
    if (row.current) markOverflow(row.current);
  }, [content]);
  useEffect(() => {
    row.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active]);
  return row;
}

// Toggle chips in one toolbar: a single tab stop on the pressed chip, arrows
// between chips; pressing the active tag again clears it. A scope without tags
// has nothing to filter by, so the row is left out.
function TagChips({
  tags,
  tagFilter,
  setTagFilter,
}: {
  tags: [string, number][];
  tagFilter: string;
  setTagFilter: (tag: string) => void;
}) {
  const labelId = useLabelId();
  const row = useScrollableRow(
    tags.length > 0,
    tagFilter,
    tags.map(([tag, count]) => `${tag} ${count}`).join("\n"),
  );
  if (tags.length === 0) return null;
  return (
    <div
      ref={row}
      className="fragments-filter-row"
      role="toolbar"
      aria-labelledby={labelId("filter")}
      onKeyDown={moveInGroup}
    >
      <button
        className={!tagFilter ? "active" : ""}
        aria-pressed={!tagFilter}
        tabIndex={!tagFilter ? 0 : -1}
        onClick={() => setTagFilter("")}
      >
        All
      </button>
      {tags.map(([tag, count]) => (
        <button
          key={tag}
          className={tagFilter === tag ? "active" : ""}
          aria-pressed={tagFilter === tag}
          tabIndex={tagFilter === tag ? 0 : -1}
          onClick={() => setTagFilter(tagFilter === tag ? "" : tag)}
        >
          <span dir="auto">#{tag}</span>
          <small>{count.toLocaleString()}</small>
        </button>
      ))}
    </div>
  );
}

function ListPane() {
  const labelId = useLabelId();
  const {
    mobilePane,
    query,
    setQuery,
    scope,
    tagFilter,
    setTagFilter,
    scopeTags,
    filtered,
    sort,
    setSort,
    selected,
    preview,
    choose,
    library,
    narrow,
    view,
    entries,
  } = useAppContext();
  const searchInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLElement>(null);
  const focusAfterRender = useFocusAfterRender();
  const rowBack = filtered.some((item) => item.path === selected);
  // Indexed under its path, yet not listed, and no collection move about to
  // bring the scope after it: the open note now lives outside this list.
  const rowGone =
    !rowBack &&
    entries.some((item) => item.path === selected) &&
    !(scope.kind === "collection" && library.movePending(scope.value ?? ""));
  const keepRowFocus = useOpenRowFocusKept(results, rowBack, rowGone, () => searchInput.current);
  // The list's tab stop: the selected row, else the first one shown.
  const listRow = (): HTMLElement | null | undefined =>
    results.current?.querySelector<HTMLElement>('.fragments-result[tabindex="0"]');
  const enter = (path: string): void => {
    choose(path);
    // A single-pane layout shows the editor and focuses its title; side by
    // side, Enter moves on to the fragment's text.
    if (!narrow)
      focusAfterRender(() =>
        view.containerEl.querySelector<HTMLElement>("textarea.fragments-editor"),
      );
  };
  // The active filter must stay reachable even when its tag ranks below the top
  // five, otherwise the row looks unfiltered while the list is filtered.
  const visibleTags = scopeTags.slice(0, 5);
  if (tagFilter && !visibleTags.some(([tag]) => tag === tagFilter))
    visibleTags.push(scopeTags.find(([tag]) => tag === tagFilter) ?? [tagFilter, 0]);
  const listIdentity = JSON.stringify([scope, tagFilter, query, sort]);
  const placeholder =
    scope.kind === "all" ? "Search all snippets…" : `Search in ${labelScope(scope)}…`;
  const searching = Boolean(query.trim());
  return (
    <>
      <section
        ref={results}
        className={`fragments-list-pane ${mobilePane === "list" ? "mobile-active" : ""}`}
        aria-labelledby={labelId("list")}
        onFocus={keepRowFocus}
      >
        <header className="fragments-list-header">
          <div className="fragments-search">
            <Search size={14} />
            <span className="fragments-search-field">
              <input
                dir="auto"
                ref={searchInput}
                className="fragments-search-input"
                aria-labelledby={labelId("search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    // Escape clears the query first, then moves on to the list.
                    if (query) setQuery("");
                    else focusFirst(listRow);
                  } else if (
                    (event.key === "ArrowDown" || event.key === "Enter") &&
                    !event.nativeEvent.isComposing
                  ) {
                    // Reach the results without opening one.
                    if (focusFirst(listRow)) event.preventDefault();
                  }
                }}
                placeholder={placeholder}
              />
              {/* Chromium clips a focused field's own placeholder mid-word; this
                  copy, shown only while the field is empty, ends in an ellipsis
                  whether or not the field has focus. */}
              <span className="fragments-search-placeholder" aria-hidden="true" dir="auto">
                {placeholder}
              </span>
            </span>
            {/* The slot stays reserved so the field does not narrow as you type. */}
            <button
              type="button"
              className={query ? "" : "is-empty"}
              aria-label="Clear search"
              disabled={!query}
              onClick={() => {
                setQuery("");
                searchInput.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          </div>
          <TagChips tags={visibleTags} tagFilter={tagFilter} setTagFilter={setTagFilter} />
          <div className="fragments-list-summary">
            <span aria-live="polite">{plural(filtered.length, "snippet", "snippets")}</span>
            {/* The visible value is part of the name ("Sort: Recent"). A query
                ranks by relevance, so sorting is off while searching. */}
            <button
              className="fragments-sort"
              aria-disabled={searching}
              title={searching ? "Sorted by relevance while searching" : undefined}
              onClick={() => {
                if (!searching) setSort(sort === "recent" ? "name" : "recent");
              }}
            >
              <span className="fragments-sr-only">Sort: </span>
              {searching ? "Best match" : sort === "recent" ? "Recent" : "Name"}
              <ArrowUpDown size={12} aria-hidden="true" />
            </button>
          </div>
        </header>
        {filtered.length ? (
          <VirtualList
            items={filtered}
            query={query}
            selected={selected}
            select={preview}
            open={choose}
            enter={enter}
            resetKey={listIdentity}
            indexing={library.indexing}
          />
        ) : (
          <ListEmpty focusSearch={() => searchInput.current?.focus()} />
        )}
      </section>
    </>
  );
}

// The empty list says why it is empty and offers the way out that fits: clear
// the search inside the scope, search everywhere, or create a snippet here.
// Both search actions take the empty state (and the focused button) away, so
// focus moves to the search field.
function ListEmpty({ focusSearch }: { focusSearch: () => void }) {
  const { scope, query, tagFilter, setQuery, setTagFilter, searchAllScopes, createFragment } =
    useAppContext();
  const state = listEmptyState(scope, query, tagFilter);
  const action = Match.value(state).pipe(
    Match.discriminator("kind")("no-match", ({ searchAll }) => (
      <div className="fragments-empty-actions">
        <button
          onClick={() => {
            setQuery("");
            setTagFilter("");
            focusSearch();
          }}
        >
          Clear search
        </button>
        {searchAll && (
          <button
            onClick={() => {
              searchAllScopes();
              focusSearch();
            }}
          >
            Search all snippets
          </button>
        )}
      </div>
    )),
    Match.discriminator("kind")("empty-collection", () => (
      <button className="fragments-primary" onClick={() => void createFragment()}>
        <Plus size={14} /> New snippet here
      </button>
    )),
    Match.discriminator("kind")("empty-scope", () => null),
    Match.discriminator("kind")("empty-library", () => (
      <button onClick={() => void createFragment()}>Create a snippet</button>
    )),
    Match.exhaustive,
  );
  return (
    <div className="fragments-empty">
      {state.kind === "no-match" && <SearchX size={20} aria-hidden="true" />}
      <span dir="auto">{state.message}</span>
      {action}
    </div>
  );
}

function ScratchpadToggle({ open, toggle }: { open: boolean; toggle: () => void }) {
  return (
    <button
      className={`fragments-scratch-toggle ${open ? "mode-active" : ""}`}
      aria-label="Scratchpad"
      aria-pressed={open}
      onClick={toggle}
    >
      {/* The pad sits beside or below the fragment by the pane's width (CSS
          container query); the matching icon shows. */}
      {open ? (
        <>
          <PanelRightClose className="is-side" size={16} />
          <PanelBottomClose className="is-stacked" size={16} />
        </>
      ) : (
        <>
          <PanelRightOpen className="is-side" size={16} />
          <PanelBottomOpen className="is-stacked" size={16} />
        </>
      )}
    </button>
  );
}

type ScratchpadStatus = "loading" | "empty" | "dirty" | "saving" | "saved" | "conflict" | "error";

interface ScratchpadSession {
  path: string;
  text: string;
  saved: string;
  ready: boolean;
  conflicted: boolean;
  pending: Promise<void>;
  timer?: number;
  // The conflict alert this session raised; Reload from disk resolves it.
  conflictNotice?: string;
}

function useScratchpad(library: FragmentLibrary, path: string) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<ScratchpadStatus>("loading");
  const session = useRef<ScratchpadSession | null>(null);

  const flush = useCallback(
    (current: ScratchpadSession) => {
      if (current.timer !== undefined) window.clearTimeout(current.timer);
      current.timer = undefined;
      if (!current.ready || current.conflicted) return;
      const next = current.text;
      current.pending = current.pending
        .then(async () => {
          if (current.conflicted) return;
          // A conflicted session stays conflicted until the pad is reopened:
          // adopting the file's text as a baseline here would let the next
          // keystroke silently overwrite the external edit.
          // The pad file can be deleted externally; adopt that so the next write
          // recreates it instead of failing the expected-content guard.
          if (!library.hasScratchpad()) current.saved = "";
          if (next === current.saved) {
            if (session.current === current) setStatus("saved");
            return;
          }
          if (session.current === current) setStatus("saving");
          await library.saveScratchpad(current.path, next, current.saved);
          current.saved = next;
          if (session.current === current)
            setStatus(current.text === current.saved ? "saved" : "dirty");
        })
        .catch((error: Error) => {
          const first = !current.conflicted;
          if (error instanceof ScratchpadConflictError) current.conflicted = true;
          if (session.current === current) {
            setStatus(current.conflicted ? "conflict" : "error");
            if (first && current.conflicted) current.conflictNotice = plainError(error.message);
            if (first) errorNotice(error);
          }
        });
    },
    [library],
  );

  useEffect(() => {
    const current: ScratchpadSession = {
      path,
      text: "",
      saved: "",
      ready: false,
      conflicted: false,
      pending: Promise.resolve(),
    };
    session.current = current;
    setText("");
    setStatus("loading");
    let active = true;
    void library
      .readScratchpad(path)
      .then((loaded) => {
        if (!active) return;
        current.text = loaded;
        current.saved = loaded;
        current.ready = true;
        setText(loaded);
        setStatus(library.hasScratchpad() ? "saved" : "empty");
      })
      .catch((error: Error) => {
        if (!active) return;
        // The read failed (permission error, or the path resolves to a folder).
        // Accept input anyway: an editor that looks editable but reverts every
        // keystroke silently loses text, while a save attempt surfaces the real
        // error and keeps the buffer on screen.
        current.text = "";
        current.saved = "";
        current.ready = true;
        setStatus("error");
        errorNotice(error);
      });
    return () => {
      active = false;
      flush(current);
      if (session.current === current) session.current = null;
    };
  }, [library, path, flush]);

  const editScratchpad = (value: string): void => {
    const current = session.current;
    if (!current?.ready) return;
    current.text = value;
    setText(value);
    setStatus(current.conflicted ? "conflict" : "dirty");
    if (current.timer !== undefined) window.clearTimeout(current.timer);
    if (!current.conflicted) current.timer = window.setTimeout(() => flush(current), 500);
  };

  const saveScratchpad = (): void => {
    if (session.current) flush(session.current);
  };

  // A conflict is otherwise unrecoverable while the view stays open: the pad
  // path never changes, so the session would keep saving against a stale
  // baseline. Re-reading the file rebaselines it.
  const reloadScratchpad = useCallback((): void => {
    const current = session.current;
    if (!current) return;
    if (current.timer !== undefined) window.clearTimeout(current.timer);
    current.timer = undefined;
    setStatus("loading");
    // Blur may already have queued another flush. Drain that whole chain before
    // adopting a new baseline, so an old write cannot use the reloaded text as
    // permission to overwrite the external edit.
    void current.pending
      .then(() => library.readScratchpad(current.path))
      .then((loaded) => {
        if (session.current !== current) return;
        current.text = loaded;
        current.saved = loaded;
        current.ready = true;
        current.conflicted = false;
        if (current.conflictNotice !== undefined) withdrawNotice(current.conflictNotice);
        current.conflictNotice = undefined;
        setText(loaded);
        setStatus(library.hasScratchpad() ? "saved" : "empty");
      })
      .catch((error: Error) => {
        if (session.current !== current) return;
        setStatus("error");
        errorNotice(error);
      });
  }, [library]);

  useFollowExternalPad(library, session, setText, setStatus);

  // The file can disappear while the pad is open (external delete); "saved" must
  // not outlive it.
  const shownStatus: ScratchpadStatus =
    status === "saved" && !library.hasScratchpad() ? "empty" : status;
  return {
    text: session.current?.path === path ? text : "",
    status: session.current?.path === path ? shownStatus : "loading",
    editScratchpad,
    saveScratchpad,
    reloadScratchpad,
  };
}

// A pad with no unsaved text follows external edits to its file. Unsaved
// text is never replaced: its next save meets the conflict instead. A deleted
// file is not adopted either; the next edit re-creates it.
function useFollowExternalPad(
  library: FragmentLibrary,
  session: RefObject<ScratchpadSession | null>,
  setText: (text: string) => void,
  setStatus: (status: ScratchpadStatus) => void,
): void {
  const current = session.current;
  const stamp = current ? library.fileStamp(current.path) : undefined;
  useEffect(() => {
    const pad = session.current;
    const clean = (): boolean =>
      session.current === pad &&
      pad !== null &&
      pad.ready &&
      !pad.conflicted &&
      pad.timer === undefined &&
      pad.text === pad.saved;
    if (stamp === undefined || !clean() || !pad) return undefined;
    let active = true;
    // Our own saves move the stamp too; reading after them finds the baseline.
    void pad.pending
      .then(() => library.readScratchpad(pad.path))
      .then((loaded) => {
        if (!active || !clean() || loaded === pad.saved) return;
        pad.text = loaded;
        pad.saved = loaded;
        setText(loaded);
        setStatus("saved");
      })
      // A failed read keeps the text on screen; the next save reports a real
      // storage problem through the pad's own status.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [library, session, stamp, setText, setStatus]);
}

const scratchpadStatusText: Record<ScratchpadStatus, string> = {
  loading: "Loading…",
  empty: "Not saved yet",
  dirty: "Unsaved changes",
  saving: "Saving…",
  saved: "Saved in vault",
  conflict: "Changed on disk",
  error: "Could not save",
};

function Scratchpad({
  text,
  status,
  onChange,
  onSave,
  onReload,
}: {
  text: string;
  status: ScratchpadStatus;
  onChange: (text: string) => void;
  onSave: () => void;
  onReload: () => void;
}) {
  const labelId = useLabelId();
  const { copyText } = useAppContext();
  const [copied, flagCopied] = useTransientFlag(1200);
  const editor = useRef<HTMLTextAreaElement>(null);
  // Reload removes its own button; the reloaded text takes focus instead.
  useFocusWhenRemoved(
    () => editor.current?.ownerDocument,
    status === "conflict" || status === "error",
    status !== "loading",
    () => editor.current,
  );
  return (
    <section className="fragments-scratchpad" aria-labelledby={labelId("scratchpad")}>
      <header className="fragments-scratchpad-header">
        <strong>Scratchpad</strong>
        <span aria-live="polite" data-status={status}>
          {scratchpadStatusText[status]}
        </span>
        {(status === "conflict" || status === "error") && (
          <div className="fragments-scratchpad-actions">
            <button
              type="button"
              onClick={() => void copyText(text).then((done) => done && flagCopied())}
            >
              <CopyLabel copied={copied}>Copy text</CopyLabel>
            </button>
            <button type="button" onClick={onReload}>
              Reload from disk
            </button>
          </div>
        )}
      </header>
      <textarea
        ref={editor}
        dir="auto"
        className="fragments-scratchpad-editor"
        aria-labelledby={labelId("scratchpadText")}
        spellCheck={false}
        disabled={status === "loading"}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onSave}
        onKeyDown={(event) => {
          if (modKey(event, Platform.isMacOS, "s")) {
            event.preventDefault();
            event.stopPropagation();
            onSave();
          }
        }}
        placeholder="Type or paste here…"
      />
    </section>
  );
}

// One status and at most one action: the status says where the fragment
// stands, and Save appears only while there is something to save. The action
// keeps a fixed slot so the status never moves as the state changes.
// An explicit save confirms in the footer, not in a notice: the status
// brightens for a moment and the live region says "Saved".
function useSavedFlash(savedTick: number, announce: (message: string) => void): boolean {
  const [flash, trigger] = useTransientFlag(600);
  const seen = useRef(savedTick);
  useEffect(() => {
    if (savedTick === seen.current) return;
    seen.current = savedTick;
    trigger();
    announce("Saved");
  }, [savedTick, trigger, announce]);
  return flash;
}

function FragmentFooter() {
  const { draft, dirty, conflicted, selectedItem, save, view } = useAppContext();
  const { savedTick, announce } = useAppContext();
  const flash = useSavedFlash(savedTick, announce);
  const { now } = useAppContext();
  const counts = useMemo(
    () => ({ chars: countCharacters(draft), words: countWords(draft) }),
    [draft],
  );
  const offerSave = dirty && !conflicted;
  // Save leaves once the write lands; keep a keyboard user in the text.
  useFocusWhenRemoved(
    () => view.containerEl.ownerDocument,
    offerSave,
    true,
    () => view.containerEl.querySelector<HTMLElement>("textarea.fragments-editor"),
  );
  if (!selectedItem) return null;
  // A conflict fences saves, so no action is offered while it lasts.
  const [state, status] = conflicted
    ? ["problem", "Changed on disk · not saved"]
    : dirty
      ? ["dirty", "Unsaved"]
      : ["saved", `Saved · edited ${formatAge(selectedItem.modified, now)}`];
  return (
    <footer className="fragments-editor-footer">
      <span>
        {plural(counts.chars, "char", "chars")} · {plural(counts.words, "word", "words")}
      </span>
      <span
        className="fragments-save-status"
        data-state={state}
        data-flash={flash ? "true" : undefined}
      >
        {status}
      </span>
      <span className="fragments-save-action">
        {offerSave && <button onClick={() => void save()}>Save</button>}
      </span>
    </footer>
  );
}

// The header search is an icon button until it is opened: by that button
// (click, tap or keyboard focus), by "/" while focus is not in a text field, or
// by the narrow bar's search button. It then covers the title's column, so the
// toolbar keeps its place. Closing it with Escape returns focus to where it was
// when it opened, or to the button.
function useHeaderSearch(
  view: FragmentsView,
  state: {
    narrow: boolean;
    mobilePane: MobilePane;
    setMobilePane: (pane: MobilePane) => void;
    open: boolean;
  },
) {
  const [searchOpen, setSearchOpen] = useState(false);
  const origin = useRef<Element | null>(null);
  // The single-pane layout shows the editor to open the search; Escape goes
  // back to the pane it was opened from.
  const originPane = useRef<MobilePane | null>(null);
  // Focus handed back to the closed button must not open it again.
  const restoring = useRef(false);
  const openSearch = (from: Element | null): boolean => {
    if (state.open) return false;
    const container = view.containerEl;
    origin.current = from && container.contains(from) ? from : null;
    const switching = state.narrow && state.mobilePane !== "editor";
    originPane.current = switching ? state.mobilePane : null;
    flushSync(() => {
      if (switching) state.setMobilePane("editor");
      setSearchOpen(true);
    });
    return focusFirst(() =>
      container.querySelector<HTMLElement>("input.fragments-global-search-input"),
    );
  };
  const closeSearch = (returnFocus: boolean): void => {
    const pane = originPane.current;
    originPane.current = null;
    if (!returnFocus) {
      setSearchOpen(false);
      return;
    }
    flushSync(() => {
      setSearchOpen(false);
      if (pane) state.setMobilePane(pane);
    });
    const from = origin.current;
    origin.current = null;
    restoring.current = true;
    focusFirst(
      () => (isElement(from) ? (from as HTMLElement) : null),
      () => view.containerEl.querySelector<HTMLElement>(".fragments-header-search-toggle"),
    );
    restoring.current = false;
  };
  return { searchOpen, openSearch, closeSearch, searchRestoring: restoring };
}

function GlobalSearch() {
  const labelId = useLabelId();
  const { searchIndex, chooseGlobal, view, searchOpen, openSearch, closeSearch, searchRestoring } =
    useAppContext();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(
    () => (query.trim() ? searchFragments(searchIndex, { query, limit: 12 }) : []),
    [searchIndex, query],
  );

  useEffect(() => {
    // A result can disappear while the dropdown is open (external rename or
    // delete); keep the highlight on a row that still exists.
    setActive((current) => Math.min(current, Math.max(results.length - 1, 0)));
  }, [results.length]);

  useEffect(() => {
    if (!open) return undefined;
    const node = root.current;
    const closeOutside = (event: PointerEvent): void => {
      if (isNode(event.target) && !node?.contains(event.target)) setOpen(false);
    };
    // Leaving the field with the keyboard (Tab, programmatic focus) must close the
    // listbox too; a pointerdown listener alone only covers mouse users.
    const closeOnFocusOut = (event: FocusEvent): void => {
      if (isNode(event.relatedTarget) && node?.contains(event.relatedTarget)) return;
      setOpen(false);
    };
    const doc = view.containerEl.ownerDocument;
    doc.addEventListener("pointerdown", closeOutside);
    node?.addEventListener("focusout", closeOnFocusOut);
    return () => {
      doc.removeEventListener("pointerdown", closeOutside);
      node?.removeEventListener("focusout", closeOnFocusOut);
    };
  }, [open, view]);

  useEffect(() => {
    if (open)
      root.current
        ?.querySelector(`#fragments-global-result-${active}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open, query]);

  // The opened fragment's text, where Enter and the last Escape hand focus.
  const fragmentText = (): HTMLElement | null =>
    view.containerEl.querySelector<HTMLElement>(".fragments-editor");
  const select = (path: string): void => {
    chooseGlobal(path);
    setQuery("");
    setOpen(false);
    // Preview has no text field: the search closes onto its button.
    if (!focusFirst(fragmentText)) closeSearch(true);
  };

  return (
    <div
      className={`fragments-header-search ${searchOpen ? "is-open" : ""}`}
      ref={root}
      onBlur={(event) => {
        // Leaving without a pick drops the query and closes the field, so
        // refocusing does not reopen stale results. A blur from switching
        // windows keeps both, and so does moving within the search (its clear
        // button).
        const next = event.relatedTarget;
        const kept = isNode(next)
          ? root.current?.contains(next)
          : !view.containerEl.ownerDocument.hasFocus();
        if (kept) return;
        setQuery("");
        closeSearch(false);
      }}
    >
      <button
        type="button"
        className="fragments-header-search-toggle"
        aria-label="Search all snippets (/)"
        aria-labelledby={labelId("searchToggle")}
        aria-keyshortcuts="/"
        aria-expanded={searchOpen}
        onFocus={(event) => {
          // Tabbing in opens it; focus handed back by Escape, or restored as
          // the window regains focus (no previous element), does not.
          if (!searchRestoring.current && event.relatedTarget) openSearch(event.currentTarget);
        }}
        onClick={(event) => openSearch(event.currentTarget)}
      >
        <Search size={16} />
      </button>
      <div className="fragments-global-search">
        <Search size={14} aria-hidden="true" />
        <input
          dir="auto"
          ref={input}
          role="combobox"
          className="fragments-global-search-input"
          aria-labelledby={labelId("globalSearch")}
          aria-autocomplete="list"
          aria-expanded={open && Boolean(query.trim())}
          aria-controls={open && query.trim() ? "fragments-global-results" : undefined}
          aria-activedescendant={
            open && results[active] ? `fragments-global-result-${active}` : undefined
          }
          value={query}
          onFocus={() => {
            setOpen(true);
            if (!searchOpen) openSearch(null);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((current) => Math.min(current + 1, Math.max(results.length - 1, 0)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((current) => Math.max(current - 1, 0));
            } else if (event.key === "Home" && results.length) {
              event.preventDefault();
              setActive(0);
            } else if (event.key === "End" && results.length) {
              event.preventDefault();
              setActive(results.length - 1);
            } else if (event.key === "Enter" && !event.nativeEvent.isComposing && results[active]) {
              event.preventDefault();
              select(results[active].path);
            } else if (event.key === "Escape") {
              // Combobox Escape: close the list, then clear the query, then leave.
              event.stopPropagation();
              if (open && query.trim()) setOpen(false);
              else if (query) setQuery("");
              else closeSearch(true);
            }
          }}
          placeholder="Search titles and tags…"
        />
        <button
          type="button"
          className={query ? "" : "is-empty"}
          aria-label="Clear global search"
          disabled={!query}
          onClick={() => {
            setQuery("");
            input.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      </div>
      {open && query.trim() && (
        <div
          className="fragments-global-results"
          id="fragments-global-results"
          role="listbox"
          aria-labelledby={labelId("globalResults")}
        >
          <div className="fragments-global-results-label">All snippets · titles and tags</div>
          {results.length ? (
            results.map((fragment, resultIndex) => (
              <button
                id={`fragments-global-result-${resultIndex}`}
                role="option"
                tabIndex={-1}
                aria-selected={resultIndex === active}
                className={resultIndex === active ? "is-active" : ""}
                key={fragment.path}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(resultIndex)}
                onClick={() => select(fragment.path)}
              >
                <span className="fragments-global-result-title" dir="auto">
                  <Highlight text={fragment.title} query={query} />
                </span>
                <span className="fragments-global-result-detail" dir="auto">
                  {fragment.collection || "All snippets"}
                  {fragment.tags.length > 0 && " · "}
                  {/* Tags are searched with titles, so a tag hit is marked too. */}
                  {fragment.tags.length > 0 && (
                    <Highlight
                      text={fragment.tags.map((tag) => `#${tag}`).join(" ")}
                      query={query}
                    />
                  )}
                </span>
              </button>
            ))
          ) : (
            <p className="fragments-global-no-results" role="status" dir="auto">
              {noTitlesOrTagsMatch(query)}
            </p>
          )}
          {results.length > 0 && (
            <div className="fragments-global-results-hint" aria-hidden="true">
              ↑ ↓ Navigate · Enter Open · Esc Close
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function EditorToolbar({
  scratchOpen,
  toggleScratchpad,
}: {
  scratchOpen: boolean;
  toggleScratchpad: () => void;
}) {
  const labelId = useLabelId();
  const {
    selectedItem,
    creationRevision,
    creationFocus,
    creating,
    draftReady,
    noteKey,
    setMobilePane,
    rename,
    toggleStar,
    mode,
    setMode,
    copy,
    trash,
  } = useAppContext();
  const [copied, flagCopied] = useTransientFlag(1200);
  const titleInput = useRef<HTMLInputElement>(null);
  // Enter committed the title: focus must land somewhere after the rename.
  const titleCommitted = useRef(false);
  const focusAfterRender = useFocusAfterRender();
  const focusedCreation = useRef(creationRevision);
  useLayoutEffect(() => {
    if (creating || focusedCreation.current === creationRevision || !titleInput.current) return;
    focusedCreation.current = creationRevision;
    const text = titleInput.current
      .closest(".fragments-editor-pane")
      ?.querySelector<HTMLElement>("textarea.fragments-editor");
    if (creationFocus.current === "text" && focusFirst(() => text)) return;
    titleInput.current.focus();
    titleInput.current.select();
  }, [creating, creationRevision, creationFocus]);
  // Keep the uncontrolled field in sync with the committed title unless the user
  // has typed into it: remounting the input on every title change would drop
  // the text typed but not yet committed. A focused field the user has not
  // touched still follows (a rename remounts it with the old title first).
  const shownTitle = useRef<{ input: HTMLInputElement; title: string } | null>(null);
  useEffect(() => {
    const input = titleInput.current;
    if (!input) return;
    const shown =
      shownTitle.current?.input === input ? shownTitle.current.title : input.defaultValue;
    const untouched = input.value === shown;
    if (input === input.ownerDocument.activeElement && !untouched) return;
    const title = selectedItem?.title ?? "";
    if (input.value !== title) input.value = title;
    shownTitle.current = { input, title };
  }, [selectedItem?.title, selectedItem?.path, creationRevision]);
  return (
    <header className="fragments-editor-header">
      <button
        className="fragments-back"
        aria-label="Back to snippet list"
        onClick={() => setMobilePane("list")}
      >
        <ChevronRight size={16} />
      </button>
      {selectedItem ? (
        <>
          <div className="fragments-title-wrap">
            <input
              dir="auto"
              ref={titleInput}
              key={`${creationRevision}:${noteKey ?? selectedItem.path}`}
              className="fragments-title-input"
              aria-labelledby={labelId("title")}
              title={selectedItem.title}
              defaultValue={selectedItem.title}
              readOnly={creating}
              onBlur={(event) => {
                const input = event.currentTarget;
                const committed = titleCommitted.current;
                titleCommitted.current = false;
                const pane = input.closest(".fragments-editor-pane");
                void rename(input.value).then((renamed) => {
                  // The field is uncontrolled, so a rejected rename would keep
                  // showing text the fragment never received. Once it shows the
                  // saved title again, nothing is unsaved: the alert alone
                  // explains the refusal.
                  if (!renamed && input.isConnected) input.value = selectedItem.title;
                  // Enter already moved to the fragment text. Without one
                  // (Preview) focus returns to the title, which a rename
                  // replaces: focus the new field once it has rendered.
                  if (!committed || !focusLost(input.ownerDocument)) return;
                  focusAfterRender(
                    () => pane?.querySelector<HTMLElement>("textarea.fragments-editor"),
                    () => titleInput.current,
                  );
                });
              }}
              onKeyDown={(event) => {
                const input = event.currentTarget;
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  // Commit through blur and move straight on to the fragment
                  // text: it stays read-only while the rename moves the note,
                  // and keeps the keys typed meanwhile. Without this the key
                  // would type a newline into the text.
                  event.preventDefault();
                  titleCommitted.current = true;
                  const text = input
                    .closest(".fragments-editor-pane")
                    ?.querySelector<HTMLElement>("textarea.fragments-editor");
                  if (!focusFirst(() => text)) input.blur();
                }
                if (event.key === "Escape") {
                  // Cancel the edit in place: restore the committed title and
                  // keep focus (a later blur sees no change to rename).
                  input.value = selectedItem.title;
                  event.stopPropagation();
                }
              }}
            />
            <small title={selectedItem.path}>{selectedItem.collection || "All snippets"}</small>
            {/* After the title, as drawn: an icon at the end of the title's
                column that opens over that column. */}
            <GlobalSearch />
          </div>
          <button
            className={selectedItem.starred ? "fragments-star starred" : "fragments-star"}
            aria-label="Star"
            aria-pressed={selectedItem.starred}
            onClick={() => void toggleStar()}
          >
            <Star size={16} fill={selectedItem.starred ? "currentColor" : "none"} />
          </button>
          {/* Edit and Preview are one two-way control: a shared capsule
              whose pressed segment is tinted, so Copy stays the one filled
              accent action. */}
          <div className="fragments-mode-switch" role="group" aria-labelledby={labelId("mode")}>
            <button
              className={mode === "edit" ? "mode-active" : ""}
              aria-label={`Edit snippet (${MODE_SHORTCUT})`}
              aria-labelledby={labelId("editMode")}
              aria-keyshortcuts={Platform.isMacOS ? "Meta+E" : "Control+E"}
              aria-pressed={mode === "edit"}
              onClick={() => setMode("edit")}
            >
              <Pencil size={16} />
            </button>
            <button
              className={mode === "preview" ? "mode-active" : ""}
              aria-label={`Preview snippet (${MODE_SHORTCUT})`}
              aria-labelledby={labelId("previewMode")}
              aria-keyshortcuts={Platform.isMacOS ? "Meta+E" : "Control+E"}
              aria-pressed={mode === "preview"}
              onClick={() => setMode("preview")}
            >
              <Eye size={16} />
            </button>
          </div>
          <ScratchpadToggle open={scratchOpen} toggle={toggleScratchpad} />
          <button
            className="fragments-primary fragments-copy"
            aria-label="Copy snippet"
            disabled={!draftReady}
            onClick={() => void copy().then((done) => done && flagCopied())}
          >
            {/* The icon turns into a check in the same 16 px slot. */}
            <span className="fragments-copy-icons" data-copied={copied ? "true" : undefined}>
              <Copy size={16} aria-hidden="true" />
              <Check size={16} aria-hidden="true" />
            </span>
          </button>
          <button aria-label="Move to trash" onClick={() => void trash()}>
            <Trash2 size={16} />
          </button>
        </>
      ) : (
        <>
          <div className="fragments-title-wrap">
            <strong>Fragments</strong>
            <small>All snippets</small>
            <GlobalSearch />
          </div>
        </>
      )}
    </header>
  );
}

function CollectionPicker({
  collection,
  collections,
  onChange,
}: {
  collection: string;
  collections: string[];
  onChange: (value: string) => void;
}) {
  const labelId = useLabelId();
  return (
    <PropertyField icon={<Folder size={14} />}>
      <select
        className="fragments-collection-select"
        aria-labelledby={labelId("collection")}
        title={collection || "No collection"}
        value={collection}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">No collection</option>
        {collections.map((name) => (
          <option key={name} value={name} title={name}>
            {name}
          </option>
        ))}
      </select>
    </PropertyField>
  );
}

// A property control with a leading icon that says what it holds (folder or
// language) and a trailing chevron that says it opens a list.
function PropertyField({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="fragments-field">
      <span className="fragments-field-icon" aria-hidden="true">
        {icon}
      </span>
      {children}
      <ChevronDown className="fragments-field-chevron" size={12} aria-hidden="true" />
    </span>
  );
}

// The inline tag editor's state. Its draft belongs to the fragment it was
// opened for: a selection change commits it there, not to the replacement.
const TAG_NOTE_MS = 4_000;

// A commit that had to change the typed tags says so for four seconds. The
// note stays while the pointer rests on the tags, or while focus is in them,
// and the four seconds start again once both have left. The note itself lets
// the pointer through to the text beneath, so resting there does not hold it.
function useTagNote(path: string | undefined) {
  const [tagNote, setTagNote] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!tagNote || hovered || focused) return undefined;
    const timer = window.setTimeout(() => setTagNote(null), TAG_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [tagNote, hovered, focused]);
  useEffect(() => setTagNote(null), [path]);
  const holdNote = {
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (!(isNode(next) && event.currentTarget.contains(next))) setFocused(false);
    },
  };
  return { tagNote, setTagNote, holdNote };
}

function useTagEditor(
  selectedItem: Fragment | undefined,
  noteKey: string | null,
  updateTags: (value: string, path?: string) => Promise<void>,
) {
  const [editingTags, setEditingTags] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const cancelTags = useRef(false);
  const tagButton = useRef<HTMLButtonElement>(null);
  const focusAfterRender = useFocusAfterRender();
  const tagTarget = useRef<string | null>(null);
  const previous = useRef({ path: selectedItem?.path ?? null, noteKey });
  useEffect(() => {
    const path = selectedItem?.path ?? null;
    if (previous.current.path === path) return;
    // The same note renamed or moved outside Fragments: the open field and its
    // text stay, and a later commit writes to the note's new path.
    const moved = path !== null && noteKey !== null && previous.current.noteKey === noteKey;
    previous.current = { path, noteKey };
    if (moved) {
      if (tagTarget.current !== null) tagTarget.current = path;
      return;
    }
    if (tagTarget.current !== null && !cancelTags.current)
      void updateTags(tagDraft, tagTarget.current);
    tagTarget.current = null;
    cancelTags.current = false;
    setEditingTags(false);
  }, [selectedItem?.path, noteKey]);
  const { tagNote, setTagNote, holdNote } = useTagNote(noteKey ?? undefined);
  const finishTags = (): void => {
    if (!cancelTags.current) {
      void updateTags(tagDraft, tagTarget.current ?? selectedItem?.path);
      setTagNote(
        tagCommitNote(
          selectedItem?.tags ?? [],
          normaliseTags(tagDraft),
          selectedItem?.unreadableTags,
        ),
      );
    }
    cancelTags.current = false;
    tagTarget.current = null;
    setEditingTags(false);
  };
  return {
    tagNote,
    holdNote,
    editingTags,
    setEditingTags,
    tagDraft,
    setTagDraft,
    cancelTags,
    tagTarget,
    finishTags,
    tagButton,
    focusAfterRender,
  };
}

// Whether the scratchpad is shown, and its toggle. A window shorter than
// 520 px starts with it collapsed and collapses or restores it as it is
// resized, until the user toggles it: from then on their choice stands for the
// session. A resize never collapses the pad while it holds focus.
function useScratchpadOpen(view: FragmentsView): [boolean, () => void] {
  const host = view as Partial<
    Pick<FragmentsView, "readScratchOpen" | "readScratchChosen" | "rememberScratchOpen">
  >;
  const [open, setOpen] = useState(host.readScratchOpen?.() ?? true);
  const [chosen, setChosen] = useState(host.readScratchChosen?.() ?? false);
  const [short, setShort] = useState(() => isShortWindow(windowOf(view).innerHeight));
  useEffect(() => {
    const win = windowOf(view);
    const measure = (): void => {
      const next = isShortWindow(win.innerHeight);
      const pad = view.containerEl.querySelector(".fragments-scratchpad");
      if (next && pad?.contains(pad.ownerDocument.activeElement)) return;
      setShort(next);
    };
    measure();
    win.addEventListener("resize", measure);
    return () => win.removeEventListener("resize", measure);
  }, [view]);
  const shown = scratchpadShown({ open, chosen, short });
  const toggle = (): void => {
    host.rememberScratchOpen?.(!shown);
    setOpen(!shown);
    setChosen(true);
  };
  return [shown, toggle];
}

// Two things can leave the editor pane under keyboard focus without the user
// moving it: Dismiss on the last recovered draft removes the block with its
// button, and a delete outside Fragments removes the open note's text. The
// dismissed block hands focus to the snippet on screen, as the conflict banner
// does. A deleted note hands it to the list row the editor moved on to, so the
// next keystrokes cannot land in another note's text; in the single-pane
// layout, where the list is hidden, to the button back to it.
function useEditorFocusKept(
  view: FragmentsView,
  state: {
    selectedItem: Fragment | undefined;
    recoveredShown: boolean;
    creating: boolean;
    listEmpty: boolean;
  },
): void {
  const container = view.containerEl;
  const doc = (): Document => container.ownerDocument;
  const { selectedItem, recoveredShown, creating, listEmpty } = state;
  useFocusWhenRemoved(doc, recoveredShown, true, ...paneTargets(container, "editor"));
  // The editor shows the next note only once the selection has followed the
  // list, a render after the deleted note left it.
  useFocusWhenRemoved(
    doc,
    Boolean(selectedItem),
    !creating && (Boolean(selectedItem) || listEmpty),
    ...paneTargets(container, "list"),
    () => container.querySelector<HTMLElement>(".fragments-back"),
    ...paneTargets(container, "editor"),
  );
}

function EditorPane() {
  const labelId = useLabelId();
  const {
    mobilePane,
    selectedItem,
    mode,
    updateTags,
    move,
    library,
    draft,
    draftReady,
    dirty,
    body,
    edit,
    view,
    plugin,
    createFragment,
    creating,
    showCreating,
    recovered,
    dismissRecovered,
    titleSaving,
    narrow,
    filtered,
    noteKey,
  } = useAppContext();
  useEditorFocusKept(view, {
    selectedItem,
    recoveredShown: Boolean(recovered),
    creating,
    listEmpty: !filtered.length,
  });
  const tagEditor = useTagEditor(selectedItem, noteKey, updateTags);
  const { editingTags, setEditingTags, tagDraft, setTagDraft, cancelTags, tagTarget } = tagEditor;
  const { finishTags, tagButton, focusAfterRender } = tagEditor;
  const [scratchOpen, toggleScratchpad] = useScratchpadOpen(view);
  const {
    text: scratchText,
    status: scratchStatus,
    editScratchpad,
    saveScratchpad,
    reloadScratchpad,
  } = useScratchpad(library, library.scratchpadPath());
  return (
    <>
      <main
        className={`fragments-editor-pane ${mobilePane === "editor" ? "mobile-active" : ""}`}
        aria-busy={creating}
      >
        <EditorToolbar scratchOpen={scratchOpen} toggleScratchpad={toggleScratchpad} />
        {recovered && <RecoveredDraft draft={recovered} onDismiss={dismissRecovered} />}
        {selectedItem ? (
          <>
            <div className={`fragments-editor-workspace ${scratchOpen ? "has-scratchpad" : ""}`}>
              <div className="fragments-fragment-content">
                <div className="fragments-properties">
                  <CollectionPicker
                    collection={selectedItem.collection}
                    collections={library.collections()}
                    onChange={(value) => {
                      const title = view.containerEl.querySelector<HTMLInputElement>(
                        "input.fragments-title-input",
                      );
                      void move(value, title?.value);
                    }}
                  />
                  <LanguageInput
                    key={noteKey ?? selectedItem.path}
                    item={selectedItem}
                    library={library}
                    plugin={plugin}
                  />
                  <div
                    className={`fragments-tags ${selectedItem.tags.length ? "has-tags" : ""}`}
                    {...tagEditor.holdNote}
                  >
                    {selectedItem.tags.map((tag) => (
                      <span key={tag} dir="auto" title={`#${tag}`}>
                        #{tag}
                      </span>
                    ))}
                    {editingTags ? (
                      <input
                        dir="auto"
                        className="fragments-tag-input"
                        aria-labelledby={labelId("tags")}
                        autoFocus
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={tagDraft}
                        onChange={(event) => setTagDraft(event.target.value)}
                        onBlur={finishTags}
                        onKeyDown={(event) => {
                          // The field unmounts when it closes; hand focus to the
                          // button that replaces it instead of <body>.
                          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            // Without this the key would also press that button.
                            event.preventDefault();
                            focusAfterRender(() => tagButton.current);
                            event.currentTarget.blur();
                          }
                          if (event.key === "Escape") {
                            cancelTags.current = true;
                            focusAfterRender(() => tagButton.current);
                            event.currentTarget.blur();
                            event.stopPropagation();
                          }
                        }}
                        placeholder="tag, tag"
                      />
                    ) : (
                      <button
                        ref={tagButton}
                        onClick={() => {
                          setTagDraft(tagDraftFor(selectedItem.tags));
                          tagTarget.current = selectedItem.path;
                          setEditingTags(true);
                        }}
                      >
                        + tag
                      </button>
                    )}
                  </div>
                  {/* The live region stays mounted so the note is announced. */}
                  <output className="fragments-tag-note">{tagEditor.tagNote}</output>
                </div>
                <EditorBanners />
                {mode === "edit" ? (
                  <HighlightedEditor
                    path={selectedItem.path}
                    body={draft}
                    language={selectedItem.language}
                    readOnly={!draftReady || creating || titleSaving}
                    onChange={(text) => edit(selectedItem.path, text)}
                  />
                ) : (
                  <Preview
                    body={dirty ? draft : body}
                    path={selectedItem.path}
                    view={view}
                    plugin={plugin}
                    language={selectedItem.language}
                  />
                )}
                {toastInEditor({ selectedItem, narrow, mobilePane }) && (
                  <InViewToast placement="editor" />
                )}
                <FragmentFooter />
              </div>
              {scratchOpen && (
                <Scratchpad
                  text={scratchText}
                  status={scratchStatus}
                  onChange={editScratchpad}
                  onSave={saveScratchpad}
                  onReload={reloadScratchpad}
                />
              )}
            </div>
          </>
        ) : showCreating ? (
          <div className="fragments-welcome" role="status">
            <p>Creating snippet…</p>
          </div>
        ) : (
          // The scratchpad is an independent shared file; keep it reachable
          // even when there is no fragment to show beside it.
          <div className={`fragments-editor-workspace ${scratchOpen ? "has-scratchpad" : ""}`}>
            <div className="fragments-welcome">
              <FilePlus2 size={32} />
              <h2>Your snippet library</h2>
              <p>Choose a snippet or create one to begin.</p>
              <button className="fragments-primary" onClick={() => void createFragment()}>
                New snippet
              </button>
            </div>
            {scratchOpen && (
              <Scratchpad
                text={scratchText}
                status={scratchStatus}
                onChange={editScratchpad}
                onSave={saveScratchpad}
                onReload={reloadScratchpad}
              />
            )}
          </div>
        )}
      </main>
    </>
  );
}

// Inline banners above the editor: a failed read, or an external edit that
// fenced the draft's saves until the user chooses a version.
function EditorBanners() {
  const { conflicted, copy, loadFileVersion, readFailed, retryRead, view } = useAppContext();
  const [copied, flagCopied] = useTransientFlag(1200);
  // "Load file version" and "Retry" leave with their banner; focus moves to the
  // fragment's text (or its title in Preview) instead of falling to <body>.
  const container = view.containerEl;
  const editorTargets = [
    () => container.querySelector<HTMLElement>("textarea.fragments-editor"),
    () => container.querySelector<HTMLElement>("input.fragments-title-input"),
  ];
  const doc = (): Document => container.ownerDocument;
  useFocusWhenRemoved(doc, conflicted, true, ...editorTargets);
  useFocusWhenRemoved(doc, readFailed, true, ...editorTargets);
  return (
    <>
      {conflicted && (
        // Only the message is live: the copy button's "Copied" swap would
        // otherwise re-announce the alert (the app's status says "Copied").
        <div className="fragments-read-error fragments-conflict">
          <span role="alert">This note changed outside Fragments.</span>
          <button onClick={() => void copy().then((done) => done && flagCopied())}>
            <CopyLabel copied={copied}>Copy my draft</CopyLabel>
          </button>
          <button onClick={loadFileVersion}>Load file version</button>
        </div>
      )}
      {readFailed && (
        <div className="fragments-read-error">
          <span role="alert">This snippet could not be loaded.</span>
          <button onClick={retryRead}>Retry</button>
        </div>
      )}
    </>
  );
}

// A draft whose file disappeared stays on screen until the user copies it out
// or dismisses it, instead of vanishing with the deleted fragment.
// The block can stand above an unrelated note, so it names the snippet the
// draft came from (its last known title) and, with more queued,
// which one this is. The status text changes with each draft, so a screen
// reader is told when the next one shows.
function RecoveredDraft({
  draft,
  onDismiss,
}: {
  draft: Recovered & { title: string; queued: number };
  onDismiss: () => void;
}) {
  const labelId = useLabelId();
  const { copyText } = useAppContext();
  const [copied, flagCopied] = useTransientFlag(1200);
  const { text, title, queued } = draft;
  return (
    <div className="fragments-recovered">
      <p role="status" aria-atomic="true">
        The unsaved draft of the deleted snippet <strong dir="auto">“{title}”</strong> was kept.
        {queued > 1 && ` Draft 1 of ${queued}.`}
      </p>
      <textarea
        className="fragments-recovered-text"
        aria-labelledby={labelId("recovered")}
        readOnly
        value={text}
      />
      <div className="fragments-recovered-actions">
        <button
          type="button"
          className="fragments-primary"
          onClick={() => void copyText(text).then((done) => done && flagCopied())}
        >
          <CopyLabel copied={copied}>Copy draft</CopyLabel>
        </button>
        <button type="button" className="fragments-recovered-dismiss" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Dialogs() {
  const dialogIds = useId();
  const {
    view,
    dialog,
    dialogReturn,
    setDialog,
    paletteQuery,
    setPaletteQuery,
    setPaletteIndex,
    paletteIndex,
    paletteItems,
    choosePalette,
    newTitle,
  } = useAppContext();
  const overlay = useRef<HTMLDialogElement>(null);
  // One highlight: the pointer moves the active option instead of adding a
  // hover highlight beside it. A list scrolled under a still pointer is not a
  // pointer move, so only a changed position counts.
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const pointAt = (event: React.MouseEvent, index: number): void => {
    const last = pointer.current;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (last && last.x === event.clientX && last.y === event.clientY) return;
    if (index !== paletteIndex) setPaletteIndex(index);
  };
  // Keep the active option in view as the arrows move it.
  useEffect(() => {
    overlay.current
      ?.querySelector<HTMLElement>(".fragments-palette-results .active")
      ?.scrollIntoView?.({ block: "nearest" });
  }, [paletteIndex, dialog]);

  useEffect(() => {
    const element = overlay.current;
    if (!dialog || !element) return undefined;
    const doc = element.ownerDocument;
    // The dialog's inputs take focus only here, after the opener is recorded.
    const opener = doc.activeElement;
    element.showModal();
    element.querySelector<HTMLInputElement>("input")?.focus();
    return () => {
      element.close();
      const target = dialogReturn.current;
      dialogReturn.current = null;
      // React removed the dialog before this cleanup, so the native close has
      // no node to hand focus back from and it fell to <body>. Focus that a
      // command already placed (New snippet focuses the title) stays.
      if (!focusLost(doc)) return;
      const container = view.containerEl;
      focusFirst(
        () =>
          target === "editor" ? container.querySelector<HTMLElement>(".fragments-editor") : null,
        () => {
          if (target === null || target === "editor") return null;
          const row = [
            ...container.querySelectorAll<HTMLElement>(".fragments-navigation [data-collection]"),
          ].find((candidate) => candidate.dataset.collection === target.collection);
          row?.scrollIntoView?.({ block: "nearest" });
          return row;
        },
        // Anything focusable inside the view will take focus.
        () => (opener && container.contains(opener) ? (opener as HTMLElement) : null),
        () => container.querySelector<HTMLElement>("input.fragments-search-input"),
      );
    };
  }, [dialog, dialogReturn, view]);

  return (
    <>
      {dialog && (
        <dialog
          ref={overlay}
          className={`fragments-overlay ${dialog === "palette" ? "is-palette" : ""}`}
          aria-labelledby={`${dialogIds}-name`}
          onCancel={(event) => {
            event.preventDefault();
            setDialog(null);
          }}
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            // The press would otherwise focus the backdrop after the dialog
            // closes and undo the focus restored to the opener.
            event.preventDefault();
            setDialog(null);
          }}
        >
          {/* Hidden names: an aria-label would turn into an Obsidian tooltip. */}
          <span id={`${dialogIds}-name`} hidden>
            {dialog === "collection" ? "New collection" : "Command palette"}
          </span>
          <span id={`${dialogIds}-input`} hidden>
            Search commands and snippets
          </span>
          <span id={`${dialogIds}-results`} hidden>
            Commands and snippets
          </span>
          {dialog === "palette" && (
            <div className="fragments-palette">
              <div className="fragments-palette-search">
                <Search size={16} aria-hidden="true" />
                <input
                  dir="auto"
                  role="combobox"
                  className="fragments-palette-input"
                  aria-labelledby={`${dialogIds}-input`}
                  aria-autocomplete="list"
                  aria-expanded="true"
                  aria-controls="fragments-palette-results"
                  aria-activedescendant={`fragments-palette-option-${paletteIndex}`}
                  value={paletteQuery}
                  onChange={(event) => {
                    setPaletteQuery(event.target.value);
                    setPaletteIndex(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setPaletteIndex(Math.min(paletteIndex + 1, paletteItems.length));
                    }
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setPaletteIndex(Math.max(paletteIndex - 1, 0));
                    }
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      // A pick moves focus to the fragment text during this
                      // keydown; the key's default would type a newline there.
                      event.preventDefault();
                      choosePalette(paletteIndex);
                    }
                  }}
                  placeholder="Type a command or search…"
                />
              </div>
              {/* A query that finds no snippet says so; the commands below
                  stay available. */}
              {paletteQuery.trim() && paletteItems.length === 0 && (
                <p className="fragments-palette-empty" role="status" dir="auto">
                  {noSnippetsMatch(paletteQuery)}
                </p>
              )}
              {/* Options are not tab stops: focus stays in the field, and the
                  arrows move the active option. */}
              <div
                id="fragments-palette-results"
                role="listbox"
                aria-labelledby={`${dialogIds}-results`}
                className="fragments-palette-results"
              >
                {paletteItems.length > 0 && (
                  <div role="group" aria-labelledby="fragments-palette-snippets">
                    {/* With a query the rows are ranked by match, not recency. */}
                    <p id="fragments-palette-snippets" aria-hidden="true">
                      {paletteQuery.trim() ? "Snippets" : "Recent snippets"}
                    </p>
                    {paletteItems.map((item, index) => (
                      <button
                        id={`fragments-palette-option-${index}`}
                        role="option"
                        tabIndex={-1}
                        aria-selected={paletteIndex === index}
                        className={paletteIndex === index ? "active" : ""}
                        key={item.path}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={(event) => pointAt(event, index)}
                        onClick={() => choosePalette(index)}
                      >
                        <FileText size={16} aria-hidden="true" />
                        <span dir="auto" title={item.title}>
                          <Highlight text={item.title} query={paletteQuery} />
                        </span>
                        <PaletteTag tags={item.tags} query={paletteQuery} />
                      </button>
                    ))}
                  </div>
                )}
                <div role="group" aria-labelledby="fragments-palette-commands">
                  <p id="fragments-palette-commands" aria-hidden="true">
                    Commands
                  </p>
                  <button
                    id={`fragments-palette-option-${paletteItems.length}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={paletteIndex === paletteItems.length}
                    className={paletteIndex === paletteItems.length ? "active" : ""}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={(event) => pointAt(event, paletteItems.length)}
                    onClick={() => choosePalette(paletteItems.length)}
                  >
                    <Plus size={16} aria-hidden="true" />
                    {Option.match(newTitle, {
                      onNone: () => <span>{NEW_SNIPPET_COMMAND}</span>,
                      onSome: (title) => (
                        <span title={title}>
                          {NEW_SNIPPET_COMMAND} “<bdi>{title}</bdi>”
                        </span>
                      ),
                    })}
                  </button>
                </div>
              </div>
            </div>
          )}
          {dialog === "collection" && <CollectionForm />}
        </dialog>
      )}
    </>
  );
}

// The tag a palette row shows: the one that matched, if any.
function PaletteTag({ tags, query }: { tags: readonly string[]; query: string }) {
  const tag = matchingTag(tags, query);
  return <small dir="auto">{tag ? <Highlight text={`#${tag}`} query={query} /> : ""}</small>;
}

function CollectionForm() {
  const {
    setDialog,
    newCollection,
    setNewCollection,
    createCollection,
    collectionPending,
    collectionError,
    resetCollectionError,
  } = useAppContext();
  const nameLabel = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  // A refused name leaves the field ready to correct, even when the submit
  // button (disabled while pending) held focus.
  useEffect(() => {
    if (collectionError) nameInput.current?.focus();
  }, [collectionError]);
  return (
    <form
      className="fragments-small-dialog"
      onSubmit={(event) => {
        event.preventDefault();
        void createCollection(newCollection);
      }}
    >
      <span id={nameLabel} hidden>
        Collection name
      </span>
      <header>
        <h2>New collection</h2>
        <button type="button" aria-label="Close new collection" onClick={() => setDialog(null)}>
          <X size={16} />
        </button>
      </header>
      <input
        ref={nameInput}
        dir="auto"
        className="fragments-collection-input"
        aria-labelledby={nameLabel}
        aria-invalid={collectionError ? true : undefined}
        aria-describedby={
          collectionError
            ? "fragments-collection-error fragments-collection-hint"
            : "fragments-collection-hint"
        }
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={newCollection}
        onChange={(event) => {
          setNewCollection(event.target.value);
          // The error described the old name; editing it starts over.
          resetCollectionError();
        }}
        placeholder="Collection name"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {collectionError && (
        <p className="fragments-dialog-error" id="fragments-collection-error" role="alert">
          {collectionError}
        </p>
      )}
      <p className="fragments-dialog-hint" id="fragments-collection-hint">
        Use / to nest, e.g. Shell/Git
      </p>
      <button className="fragments-primary" type="submit" disabled={collectionPending}>
        Create collection
      </button>
    </form>
  );
}
