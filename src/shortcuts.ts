import { Option } from "effect";

/** The modifier and key state a shortcut is read from. */
export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * What a key press asks of the view: toggle Edit/Preview, move to the next or
 * previous pane, or open the header search.
 */
export type ViewShortcut = "toggle-mode" | "next-pane" | "previous-pane" | "open-search";

/**
 * Ctrl/Cmd+E toggles Edit and Preview; F6 and Shift+F6 cycle the panes; "/"
 * opens the header search (Shift may be needed to type it on some layouts).
 * Other modifiers leave the key to Obsidian and the system. Whether "/" was
 * typed into a field is for the caller to check.
 */
export function viewShortcut(press: KeyPress): Option.Option<ViewShortcut> {
  const command = press.ctrlKey || press.metaKey;
  if (command && !press.altKey && !press.shiftKey && press.key.toLowerCase() === "e")
    return Option.some("toggle-mode");
  if (press.key === "F6" && !command && !press.altKey)
    return Option.some(press.shiftKey ? "previous-pane" : "next-pane");
  if (press.key === "/" && !command && !press.altKey) return Option.some("open-search");
  return Option.none();
}

/**
 * The pane F6 moves to from `current` (none when focus is in no pane): the next
 * one in order, wrapping around; backwards for Shift+F6. From outside every
 * pane, F6 starts at the first and Shift+F6 at the last.
 */
export function nextPane<P>(
  panes: readonly P[],
  current: Option.Option<P>,
  backwards: boolean,
): Option.Option<P> {
  if (panes.length === 0) return Option.none();
  const position = Option.match(current, {
    onNone: () => -1,
    onSome: (pane) => panes.indexOf(pane),
  });
  if (position < 0) return Option.fromUndefinedOr(backwards ? panes.at(-1) : panes[0]);
  const step = backwards ? panes.length - 1 : 1;
  return Option.fromUndefinedOr(panes[(position + step) % panes.length]);
}
