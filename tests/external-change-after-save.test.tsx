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

const header = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n`;

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

describe("an external change after a local save", () => {
  it("reaches the open editor", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, files, addFile } = createTestVault();
    const file = addFile("Fragments/Note.md", `${header}old body\n`, 1_000);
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
    });
    await wait(20);
    const editor = (): HTMLTextAreaElement | null =>
      viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(editor(), "mine");
      editor()?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait(900);
    expect(files.get("Fragments/Note.md")?.text).toBe(`${header}mine`);

    // Another editor rewrites the note; Obsidian reports the modify event.
    const entry = files.get("Fragments/Note.md");
    if (entry) entry.text = `${header}external body\n`;
    file.stat = { ...file.stat, mtime: Date.now() + 1_000 };
    await act(async () => {
      await library.refresh(file);
    });
    await wait(20);
    expect(editor()?.value).toBe("external body\n");
    await act(async () => root.unmount());
  });
});
