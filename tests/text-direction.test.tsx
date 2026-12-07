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

const note = `---\ntitle: Note\ntags: [שלום, alpha]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("user-content controls", () => {
  it("derive their direction from the content", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/כלים/Note.md", note, 1_000);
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

  it("include collection names, tags and tag chips", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/כלים/Note.md", note, 1_000);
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
    const direction = (selector: string, text: string): string | null | undefined =>
      [...viewEl.querySelectorAll(selector)]
        .find((element) => element.textContent === text)
        ?.getAttribute("dir");
    // Sidebar rows: the collection's own name and each tag.
    expect(direction(".fragments-navigation [data-collection] span", "כלים")).toBe("auto");
    expect(direction(".fragments-navigation button span", "#שלום")).toBe("auto");
    // Chips: the list's tag filters, the row's tags and the editor's tags.
    expect(direction(".fragments-filter-row button span", "#שלום")).toBe("auto");
    expect(direction(".fragments-result-meta small", "#שלום")).toBe("auto");
    expect(direction(".fragments-tags span", "#שלום")).toBe("auto");
    await act(async () => root.unmount());
  });
});
