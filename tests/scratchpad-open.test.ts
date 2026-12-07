import { describe, expect, it } from "vitest";
import { isShortWindow, scratchpadShown } from "../src/scratchpad";

describe("isShortWindow", () => {
  it("is short below 520 px and not before the window is measured", () => {
    expect(isShortWindow(519)).toBe(true);
    expect(isShortWindow(520)).toBe(false);
    expect(isShortWindow(900)).toBe(false);
    expect(isShortWindow(0)).toBe(false);
  });
});

describe("scratchpadShown", () => {
  it("collapses an open pad in a short window until the user chooses", () => {
    expect(scratchpadShown({ open: true, chosen: false, short: true })).toBe(false);
    expect(scratchpadShown({ open: true, chosen: false, short: false })).toBe(true);
  });

  it("follows the user's choice in any window", () => {
    expect(scratchpadShown({ open: true, chosen: true, short: true })).toBe(true);
    expect(scratchpadShown({ open: false, chosen: true, short: false })).toBe(false);
  });

  it("keeps a closed pad closed", () => {
    expect(scratchpadShown({ open: false, chosen: false, short: false })).toBe(false);
    expect(scratchpadShown({ open: false, chosen: false, short: true })).toBe(false);
  });
});
