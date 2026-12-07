import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { viewShortcut } from "../src/shortcuts";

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
