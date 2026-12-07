import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { nextPane, viewShortcut } from "../src/shortcuts";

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
  it("reads Ctrl+E and Cmd+E as the Edit/Preview toggle", () => {
    expect(viewShortcut(press("e", { ctrl: true }))).toEqual(Option.some("toggle-mode"));
    expect(viewShortcut(press("e", { meta: true }))).toEqual(Option.some("toggle-mode"));
    expect(viewShortcut(press("E", { ctrl: true }))).toEqual(Option.some("toggle-mode"));
  });

  it("leaves E alone without the command key or with other modifiers", () => {
    expect(viewShortcut(press("e"))).toEqual(Option.none());
    expect(viewShortcut(press("e", { ctrl: true, shift: true }))).toEqual(Option.none());
    expect(viewShortcut(press("e", { ctrl: true, alt: true }))).toEqual(Option.none());
    expect(viewShortcut(press("k", { ctrl: true }))).toEqual(Option.none());
  });
});

describe("viewShortcut for the header search", () => {
  it("reads / as opening the search, with or without Shift", () => {
    expect(viewShortcut(press("/"))).toEqual(Option.some("open-search"));
    expect(viewShortcut(press("/", { shift: true }))).toEqual(Option.some("open-search"));
  });

  it("leaves / with the command or Alt key to Obsidian", () => {
    expect(viewShortcut(press("/", { ctrl: true }))).toEqual(Option.none());
    expect(viewShortcut(press("/", { meta: true }))).toEqual(Option.none());
    expect(viewShortcut(press("/", { alt: true }))).toEqual(Option.none());
    expect(viewShortcut(press("?", { shift: true }))).toEqual(Option.none());
  });
});

describe("viewShortcut for panes", () => {
  it("reads F6 and Shift+F6 as the pane cycle", () => {
    expect(viewShortcut(press("F6"))).toEqual(Option.some("next-pane"));
    expect(viewShortcut(press("F6", { shift: true }))).toEqual(Option.some("previous-pane"));
  });

  it("leaves F6 with the command or Alt key to the system", () => {
    expect(viewShortcut(press("F6", { ctrl: true }))).toEqual(Option.none());
    expect(viewShortcut(press("F6", { meta: true }))).toEqual(Option.none());
    expect(viewShortcut(press("F6", { alt: true }))).toEqual(Option.none());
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
