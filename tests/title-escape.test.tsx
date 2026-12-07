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

const note = `---\ntitle: Alpha\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  vault.addFile("Fragments/Alpha.md", note, 1_000);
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
  return { root, viewEl, vault };
};

describe("title field", () => {
  it("cancels the edit on Escape instead of committing it", async () => {
    const { root, viewEl, vault } = await mount();
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    expect(input).not.toBeNull();

    await act(async () => {
      (input as HTMLInputElement).focus();
      (input as HTMLInputElement).value = "Renamed by accident";
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect((input as HTMLInputElement).value).toBe("Alpha");
    expect([...vault.files.keys()]).toEqual(["Fragments/Alpha.md"]);
    // Escape cancels the edit in place; it does not drop focus to <body>.
    expect(document.activeElement).toBe(input);
    await act(async () => root.unmount());
  });

  it("commits on Enter and moves focus to the fragment text", async () => {
    const { root, viewEl, vault } = await mount();
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    await act(async () => {
      input?.focus();
      (input as HTMLInputElement).value = "Beta";
      input?.dispatchEvent(enter);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    // Focus moves into the text during the keydown; its default would type a newline.
    expect(enter.defaultPrevented).toBe(true);
    expect([...vault.files.keys()]).toEqual(["Fragments/Beta.md"]);
    expect(accessibleName(document.activeElement)).toBe("Fragment text");
    await act(async () => root.unmount());
  });

  it("keeps keys typed into the text while a slow rename moves the note", async () => {
    const { root, viewEl, vault } = await mount();
    // A large vault updates links during a rename; model that latency.
    const fileManager = vault.app.fileManager as unknown as {
      renameFile: (file: unknown, next: string) => Promise<void>;
    };
    const rename = fileManager.renameFile.bind(fileManager);
    fileManager.renameFile = async (file, next) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await rename(file, next);
    };
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    await act(async () => {
      input?.focus();
      (input as HTMLInputElement).value = "Beta";
      input?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const text = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor");
    // Focus is already in the text, which waits read-only for the rename.
    expect(document.activeElement).toBe(text);
    expect(text?.readOnly).toBe(true);
    await act(async () => {
      text?.setSelectionRange(text.value.length, text.value.length);
      for (const key of ["h", "i", "!"])
        text?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect([...vault.files.keys()]).toEqual(["Fragments/Beta.md"]);
    const current = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor");
    expect(current?.readOnly).toBe(false);
    expect(current?.value).toBe("Body.\nhi!");
    expect(document.activeElement).toBe(current);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
    });
    expect(vault.files.get("Fragments/Beta.md")?.text).toContain("Body.\nhi!");
    await act(async () => root.unmount());
  });

  it("returns focus to the renamed title in Preview", async () => {
    const { root, viewEl, vault } = await mount();
    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>('button[aria-label^="Preview fragment"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    await act(async () => {
      input?.focus();
      (input as HTMLInputElement).value = "Gamma";
      input?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect([...vault.files.keys()]).toEqual(["Fragments/Gamma.md"]);
    const title = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    expect(title?.value).toBe("Gamma");
    expect(document.activeElement).toBe(title);
    await act(async () => root.unmount());
  });
});
