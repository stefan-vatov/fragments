import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { accessibleName } from "./accessible-name";
import { createTestVault } from "./vault";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const press = (target: EventTarget, init: KeyboardEventInit): boolean =>
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

const mount = async (active = false) => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, addFile } = createTestVault();
  addFile("Fragments/Alpha.md", "Alpha body\n", 1_000);
  const library = new FragmentLibrary(app, { folder: "Fragments" });
  await library.load();
  const plugin = {
    app,
    library,
    settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
    subscribeSettings: () => () => undefined,
    settingsSnapshot: () => 0,
  } as unknown as FragmentsPlugin;
  const viewEl = document.createElement("div");
  document.body.append(viewEl);
  const outside = document.createElement("input");
  document.body.append(outside);
  const view = {
    containerEl: viewEl,
    contentEl: viewEl,
    // Obsidian's active view: this one, or another leaf's.
    app: { workspace: { getActiveViewOfType: () => (active ? view : null) } },
  } as unknown as FragmentsView;
  const root = createRoot(viewEl);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const pressed = (): string | null | undefined =>
    viewEl
      .querySelector(".fragments-mode-switch [aria-pressed='true']")
      ?.getAttribute("aria-label");
  return { root, viewEl, outside, pressed };
};

describe("Ctrl/Cmd+E", () => {
  it("toggles Edit and Preview and keeps focus on the mode's own target", async () => {
    const { root, viewEl, pressed } = await mount();
    const text = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor")!;
    text.focus();

    await act(async () => {
      expect(press(text, { key: "e", ctrlKey: true })).toBe(false);
    });
    expect(pressed()).toBe("Preview snippet (Ctrl E)");
    expect(viewEl.querySelector("textarea.fragments-editor")).toBeNull();
    // The text left with Edit; focus is on the pressed Preview button, not the body.
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Preview snippet (Ctrl E)");

    // Off macOS, Win/Meta+E is the system's, not the mode toggle.
    await act(async () => {
      expect(press(document.activeElement!, { key: "e", metaKey: true })).toBe(true);
    });
    expect(pressed()).toBe("Preview snippet (Ctrl E)");
    await act(async () => {
      expect(press(document.activeElement!, { key: "e", ctrlKey: true })).toBe(false);
    });
    expect(pressed()).toBe("Edit snippet (Ctrl E)");
    expect(document.activeElement).toBe(viewEl.querySelector("textarea.fragments-editor"));
    await act(async () => root.unmount());
  });

  it("leaves focus elsewhere in the view where it was", async () => {
    const { root, viewEl, pressed } = await mount();
    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-search-input")!;
    search.focus();
    await act(async () => {
      press(search, { key: "e", ctrlKey: true });
    });
    expect(pressed()).toBe("Preview snippet (Ctrl E)");
    expect(document.activeElement).toBe(search);
    await act(async () => root.unmount());
  });

  it("ignores the key outside the view and with other modifiers", async () => {
    const { root, viewEl, outside, pressed } = await mount();
    outside.focus();
    await act(async () => {
      expect(press(outside, { key: "e", ctrlKey: true })).toBe(true);
    });
    // The body belongs to the view only while it is Obsidian's active view.
    await act(async () => {
      expect(press(document.body, { key: "e", ctrlKey: true })).toBe(true);
    });
    const text = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor")!;
    await act(async () => {
      expect(press(text, { key: "e", ctrlKey: true, shiftKey: true })).toBe(true);
    });
    expect(pressed()).toBe("Edit snippet (Ctrl E)");
    await act(async () => root.unmount());
  });

  it("works from the body while the view is the active one", async () => {
    const { root, pressed } = await mount(true);
    await act(async () => {
      expect(press(document.body, { key: "e", ctrlKey: true })).toBe(false);
    });
    expect(pressed()).toBe("Preview snippet (Ctrl E)");
    await act(async () => root.unmount());
  });

  it("names the shortcut on both segments", async () => {
    const { root, viewEl } = await mount();
    const segments = [...viewEl.querySelectorAll(".fragments-mode-switch button")];
    expect(segments.map((button) => button.getAttribute("aria-keyshortcuts"))).toEqual([
      "Control+E",
      "Control+E",
    ]);
    await act(async () => root.unmount());
  });

  it("announces shortcuts once: in aria-keyshortcuts and the tooltip, not the name", async () => {
    const { root, viewEl } = await mount();
    const shortcutButtons = [...viewEl.querySelectorAll("button[aria-keyshortcuts]")].map(
      (button) => ({
        name: accessibleName(button),
        keys: button.getAttribute("aria-keyshortcuts"),
        // Obsidian draws its hover tooltip from aria-label.
        tooltip: button.getAttribute("aria-label"),
      }),
    );
    expect(shortcutButtons).toEqual(
      expect.arrayContaining([
        { name: "Command palette", keys: "Control+K", tooltip: "Command palette (Ctrl K)" },
        { name: "Search all snippets", keys: "/", tooltip: "Search all snippets (/)" },
        { name: "Edit snippet", keys: "Control+E", tooltip: "Edit snippet (Ctrl E)" },
        { name: "Preview snippet", keys: "Control+E", tooltip: "Preview snippet (Ctrl E)" },
      ]),
    );
    for (const button of shortcutButtons) expect(button.name).not.toMatch(/\(/);
    await act(async () => root.unmount());
  });
});
