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

const note = `---\ntitle: Note\ntags: [keep, 2024]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("an unquoted year in a note's tags", () => {
  it("is named as removed by a commit that writes the tags", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, files, addFile } = createTestVault();
    addFile("Fragments/Note.md", note, 1_000);
    // Obsidian's YAML parser hands back the raw sequence, including the number.
    (app.metadataCache as unknown as { getFileCache: () => unknown }).getFileCache = () => ({
      frontmatter: { title: "Note", tags: ["keep", 2024] },
    });
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();
    const plugin = {
      app,
      library,
      settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
      subscribeSettings: () => () => undefined,
      settingsSnapshot: () => 0,
    } as unknown as FragmentsPlugin;
    const host = document.createElement("div");
    document.body.append(host);
    const view = { containerEl: host, contentEl: host } as unknown as FragmentsView;
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    });
    // The year is not shown as a chip.
    expect(
      [...host.querySelectorAll(".fragments-tags span")].map((chip) => chip.textContent),
    ).toEqual(["#keep"]);
    const addTag = [...host.querySelectorAll<HTMLButtonElement>(".fragments-tags button")].find(
      (button) => button.textContent === "+ tag",
    );
    await act(async () => addTag?.click());
    const input = host.querySelector<HTMLInputElement>("input.fragments-tag-input");
    expect(input?.value).toBe("keep, ");
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setValue?.call(input, "keep, fresh");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(host.querySelector(".fragments-tag-note")?.textContent).toBe("Removed #2024");
    expect(files.get("Fragments/Note.md")?.text).not.toContain("2024");
    await act(async () => root.unmount());
  });
});
