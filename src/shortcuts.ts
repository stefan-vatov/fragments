import { Option } from "effect";

/** The modifier and key state a shortcut is read from. */
export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** What a key press asks of the view. */
export type ViewShortcut = "toggle-mode";

/**
 * Ctrl/Cmd+E toggles Edit and Preview. Other modifiers leave the key to
 * Obsidian and the system.
 */
export function viewShortcut(press: KeyPress): Option.Option<ViewShortcut> {
  const command = press.ctrlKey || press.metaKey;
  if (command && !press.altKey && !press.shiftKey && press.key.toLowerCase() === "e")
    return Option.some("toggle-mode");
  return Option.none();
}
