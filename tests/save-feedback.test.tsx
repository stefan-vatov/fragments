import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { notices } from "./obsidian-stub";
import { createTestVault } from "./vault";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

describe("saving with Ctrl+S", () => {
  it("confirms in the footer and the live region instead of a notice", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    notices.length = 0;
    const vault = createTestVault();
    vault.addFile("Fragments/Note.md", note, 1_000);
    const library = new FragmentLibrary(vault.app, { folder: "Fragments" });
    await library.load();
    const plugin = {
      app: vault.app,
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
    });
    await wait(20);
    const editor = viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(editor, "Edited.\n");
      editor?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      editor?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
    });
    await wait(20);

    expect(vault.files.get("Fragments/Note.md")?.text).toContain("Edited.");
    expect(notices).toEqual([]);
    const live = viewEl.querySelector('[role="status"][aria-live="polite"]');
    expect(live?.textContent).toBe("Saved");
    const status = viewEl.querySelector(".fragments-save-status");
    expect(status?.getAttribute("data-flash")).toBe("true");
    await wait(700);
    expect(status?.hasAttribute("data-flash")).toBe(false);

    // Ctrl+S again with nothing left to write still confirms.
    const writes = vault.files.get("Fragments/Note.md")?.text;
    await act(async () => {
      editor?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
    });
    await wait(20);
    expect(status?.getAttribute("data-flash")).toBe("true");
    expect(live?.textContent?.trim()).toBe("Saved");
    expect(vault.files.get("Fragments/Note.md")?.text).toBe(writes);
    expect(notices).toEqual([]);
    await act(async () => root.unmount());
  });
});
