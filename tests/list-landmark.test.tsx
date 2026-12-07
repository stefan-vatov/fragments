import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { createTestVault } from "./vault";
import { accessibleName } from "./accessible-name";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("the fragment list", () => {
  it("is a named region whose count is announced", async () => {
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

    const list = viewEl.querySelector(".fragments-list-pane");
    expect(accessibleName(list)).toBe("Fragment list");
    const count = viewEl.querySelector(".fragments-list-summary span");
    expect(count?.getAttribute("aria-live")).toBe("polite");
    expect(count?.textContent ?? "").toContain("1 snippets");

    // The sort control's name includes its visible value; it is off while a
    // query ranks results by relevance.
    const sort = viewEl.querySelector<HTMLButtonElement>(".fragments-sort") as HTMLButtonElement;
    expect(sort.hasAttribute("aria-label")).toBe(false);
    expect(sort.textContent).toBe("Sort: Recent");
    await act(async () => sort.click());
    expect(sort.textContent).toBe("Sort: Name");
    const search = viewEl.querySelector<HTMLInputElement>(
      "input.fragments-search-input",
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "no");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(sort.textContent).toBe("Sort: Best match");
    expect(sort.getAttribute("aria-disabled")).toBe("true");
    await act(async () => sort.click());
    expect(sort.textContent).toBe("Sort: Best match");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(sort.textContent).toBe("Sort: Name");
    await act(async () => root.unmount());
  });
});
