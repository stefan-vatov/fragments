import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { createTestVault } from "./vault";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("user-content controls", () => {
  it("derive their direction from the content", async () => {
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

    const selectors = [
      "input.fragments-title-input",
      "textarea.fragments-editor",
      "textarea.fragments-scratchpad-editor",
      "input.fragments-search-input",
      "input.fragments-global-search-input",
      "input.fragments-language-input",
    ];
    for (const selector of selectors) {
      expect(viewEl.querySelector(selector)?.getAttribute("dir"), selector).toBe("auto");
    }

    // Titles and previews shown in result lists follow their own text too.
    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-global-search-input");
    await act(async () => {
      search?.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search, "note");
      search?.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const results = [
      ".fragments-result-name",
      ".fragments-result-preview",
      ".fragments-global-result-title",
      ".fragments-global-result-detail",
    ];
    for (const selector of results) {
      expect(viewEl.querySelector(selector)?.getAttribute("dir"), selector).toBe("auto");
    }
    await act(async () => root.unmount());
  });
});
