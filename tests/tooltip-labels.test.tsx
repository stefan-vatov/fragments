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

const note = `---\ntitle: Note\ntags: [shell]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

// Obsidian shows every aria-label as a hover tooltip, so only icon buttons
// may carry one; regions and fields keep their names through hidden text.
const tooltipSources = (root: Element) => ({
  labelled: [...root.querySelectorAll("[aria-label]")]
    .filter((element) => element.tagName !== "BUTTON")
    .map((element) => element.getAttribute("aria-label")),
  doubled: [...root.querySelectorAll("[title][aria-label]")].map((element) =>
    element.getAttribute("title"),
  ),
});

describe("region and field names", () => {
  it("do not raise Obsidian tooltips and keep their accessible names", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Note.md", note, 1_000);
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
    const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await act(async () => {
      viewEl.querySelector<HTMLElement>(".fragments-result")?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(tooltipSources(viewEl)).toEqual({ labelled: [], doubled: [] });
    const names = Object.fromEntries(
      [
        ".fragments-results",
        ".fragments-list-pane",
        ".fragments-search-input",
        ".fragments-filter-row",
        ".fragments-navigation",
        ".fragments-title-input",
        ".fragments-editor",
        ".fragments-language-input",
        ".fragments-collection-select",
        ".fragments-global-search-input",
      ].map((selector) => [selector, accessibleName(viewEl.querySelector(selector))]),
    );
    expect(names).toEqual({
      ".fragments-results": "Fragments",
      ".fragments-list-pane": "Fragment list",
      ".fragments-search-input": "Search fragments",
      ".fragments-filter-row": "Filter by tag",
      ".fragments-navigation": "Fragments navigation",
      ".fragments-title-input": "Fragment title",
      ".fragments-editor": "Fragment text",
      ".fragments-language-input": "Language",
      ".fragments-collection-select": "Collection",
      ".fragments-global-search-input": "Search all fragments by title or tag",
    });

    await act(async () => {
      viewEl
        .querySelector<HTMLButtonElement>('button[aria-label="Command palette (Ctrl K)"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const dialog = viewEl.querySelector("dialog");
    expect(accessibleName(dialog)).toBe("Command palette");
    expect(accessibleName(viewEl.querySelector(".fragments-palette-input"))).toBe(
      "Search commands and snippets",
    );
    expect(accessibleName(viewEl.querySelector(".fragments-palette-results"))).toBe(
      "Commands and snippets",
    );
    expect(tooltipSources(viewEl)).toEqual({ labelled: [], doubled: [] });
    await act(async () => root.unmount());
  });
});
