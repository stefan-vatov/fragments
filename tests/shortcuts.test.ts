import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { modKey, nextPane, viewShortcut } from "../src/shortcuts";

const press = (
  key: string,
  modifiers: Partial<Record<"ctrl" | "meta" | "alt" | "shift", boolean>> = {},
) => ({
  key,
  ctrlKey: modifiers.ctrl ?? false,
  metaKey: modifiers.meta ?? false,
  altKey: modifiers.alt ?? false,
  shiftKey: modifiers.shift ?? false,
});

describe("viewShortcut", () => {
  it("reads Ctrl+E off macOS and Cmd+E on macOS as the Edit/Preview toggle", () => {
    expect(viewShortcut(press("e", { ctrl: true }), false)).toEqual(Option.some("toggle-mode"));
    expect(viewShortcut(press("E", { ctrl: true }), false)).toEqual(Option.some("toggle-mode"));
    expect(viewShortcut(press("e", { meta: true }), true)).toEqual(Option.some("toggle-mode"));
  });

  it("leaves Ctrl+E to text editing on macOS and Cmd/Win+E to the system elsewhere", () => {
    expect(viewShortcut(press("e", { ctrl: true }), true)).toEqual(Option.none());
    expect(viewShortcut(press("e", { meta: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("e", { ctrl: true, meta: true }), true)).toEqual(Option.none());
  });

  it("leaves E alone without the command key or with other modifiers", () => {
    expect(viewShortcut(press("e"), false)).toEqual(Option.none());
    expect(viewShortcut(press("e", { ctrl: true, shift: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("e", { ctrl: true, alt: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("k", { ctrl: true }), false)).toEqual(Option.none());
  });
});

describe("modKey", () => {
  it("is Ctrl off macOS and Cmd on macOS, alone, with the given key", () => {
    expect(modKey(press("k", { ctrl: true }), false, "k")).toBe(true);
    expect(modKey(press("K", { ctrl: true }), false, "k")).toBe(true);
    expect(modKey(press("k", { meta: true }), true, "k")).toBe(true);
    expect(modKey(press("s", { meta: true }), true, "s")).toBe(true);
  });

  it("rejects the other platform's key, extra modifiers and other keys", () => {
    expect(modKey(press("k", { ctrl: true }), true, "k")).toBe(false);
    expect(modKey(press("k", { meta: true }), false, "k")).toBe(false);
    expect(modKey(press("s", { ctrl: true, meta: true }), false, "s")).toBe(false);
    expect(modKey(press("s", { ctrl: true, shift: true }), false, "s")).toBe(false);
    expect(modKey(press("s", { meta: true, alt: true }), true, "s")).toBe(false);
    expect(modKey(press("s", { ctrl: true }), false, "k")).toBe(false);
    expect(modKey(press("k"), false, "k")).toBe(false);
  });
});

describe("viewShortcut for the header search", () => {
  it("reads / as opening the search, with or without Shift", () => {
    expect(viewShortcut(press("/"), false)).toEqual(Option.some("open-search"));
    expect(viewShortcut(press("/", { shift: true }), false)).toEqual(Option.some("open-search"));
  });

  it("leaves / with the command or Alt key to Obsidian", () => {
    expect(viewShortcut(press("/", { ctrl: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("/", { meta: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("/", { alt: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("?", { shift: true }), false)).toEqual(Option.none());
  });
});

describe("viewShortcut for panes", () => {
  it("reads F6 and Shift+F6 as the pane cycle", () => {
    expect(viewShortcut(press("F6"), false)).toEqual(Option.some("next-pane"));
    expect(viewShortcut(press("F6", { shift: true }), false)).toEqual(Option.some("previous-pane"));
  });

  it("leaves F6 with the command or Alt key to the system", () => {
    expect(viewShortcut(press("F6", { ctrl: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("F6", { meta: true }), false)).toEqual(Option.none());
    expect(viewShortcut(press("F6", { alt: true }), false)).toEqual(Option.none());
  });
});

describe("nextPane", () => {
  const panes = ["nav", "list", "editor", "scratchpad"] as const;

  it("moves forward and wraps from the last pane to the first", () => {
    expect(nextPane(panes, Option.some("nav"), false)).toEqual(Option.some("list"));
    expect(nextPane(panes, Option.some("scratchpad"), false)).toEqual(Option.some("nav"));
  });

  it("moves backward and wraps from the first pane to the last", () => {
    expect(nextPane(panes, Option.some("list"), true)).toEqual(Option.some("nav"));
    expect(nextPane(panes, Option.some("nav"), true)).toEqual(Option.some("scratchpad"));
  });

  it("starts at either end from outside every pane", () => {
    expect(nextPane(panes, Option.none(), false)).toEqual(Option.some("nav"));
    expect(nextPane(panes, Option.none(), true)).toEqual(Option.some("scratchpad"));
    // A pane that is not on offer (the closed scratchpad) counts as outside.
    expect(nextPane(["nav", "list", "editor"], Option.some("scratchpad"), false)).toEqual(
      Option.some("nav"),
    );
  });

  it("has nowhere to go without panes", () => {
    expect(nextPane([], Option.none(), false)).toEqual(Option.none());
  });
});
