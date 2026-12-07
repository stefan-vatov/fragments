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

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody\n`;
const padPath = "Fragments/_fragments-scratchpad.md";
const tick = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function mount() {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  vault.addFile("Fragments/Note.md", note, 1_000);
  vault.addFile(padPath, "Pad text", 1_000);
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
    await tick();
  });
  const pad = viewEl.querySelector<HTMLTextAreaElement>('[aria-label="Scratchpad text"]')!;
  const status = (): string | null | undefined =>
    viewEl.querySelector("[data-status]")?.getAttribute("data-status");
  // An external editor rewrites the pad; Obsidian reports it as a modify event.
  const editOnDisk = async (text: string): Promise<void> => {
    const entry = vault.files.get(padPath)!;
    entry.text = text;
    entry.file.stat = { ...entry.file.stat, mtime: entry.file.stat.mtime + 1_000 };
    await act(async () => {
      await library.refresh(entry.file);
      await tick();
    });
  };
  const type = async (value: string): Promise<void> => {
    await act(async () => {
      pad.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        pad,
        value,
      );
      pad.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  return { vault, root, pad, status, editOnDisk, type };
}

describe("scratchpad and external edits", () => {
  it("follows an external edit while it has no unsaved text", async () => {
    const ui = await mount();
    expect(ui.pad.value).toBe("Pad text");
    await ui.editOnDisk("Edited elsewhere");
    expect(ui.pad.value).toBe("Edited elsewhere");
    expect(ui.status()).toBe("saved");

    // The adopted text is the new baseline: typing saves over it, no conflict.
    await ui.type("Edited elsewhere, then here");
    await act(async () => tick(700));
    expect(ui.vault.files.get(padPath)?.text).toBe("Edited elsewhere, then here");
    expect(ui.status()).toBe("saved");
    await act(async () => ui.root.unmount());
  });

  it("keeps unsaved local text and reports the conflict instead", async () => {
    const ui = await mount();
    await ui.type("Local, not saved yet");
    await ui.editOnDisk("Edited elsewhere");
    expect(ui.pad.value).toBe("Local, not saved yet");
    await act(async () => tick(700));
    expect(ui.status()).toBe("conflict");
    expect(ui.vault.files.get(padPath)?.text).toBe("Edited elsewhere");
    await act(async () => ui.root.unmount());
  });
});
