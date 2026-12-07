import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

const note = (title: string, body: string): string =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${body}\n`;

const tick = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// The shared setup models a dialog that hands focus back on close(). Chromium
// does not: React removes the <dialog> before the effect cleanup calls close(),
// and a detached dialog has nothing to restore. Model that here so the app has
// to restore focus itself.
const nativeClose = HTMLDialogElement.prototype.close;
beforeEach(() => {
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement): void {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  HTMLDialogElement.prototype.close = nativeClose;
});

async function mount() {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, addFile } = createTestVault();
  addFile("Fragments/Note.md", note("Note", "Body."), 2_000);
  addFile("Fragments/Docker compose.md", note("Docker compose", "services:"), 1_000);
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
    await tick();
  });
  return { root, viewEl };
}

const key = (target: Element | null, name: string): void => {
  target?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
};

async function openCollectionDialog(viewEl: HTMLElement): Promise<HTMLButtonElement> {
  const trigger = viewEl.querySelector<HTMLButtonElement>('button[aria-label="New collection"]');
  expect(trigger).not.toBeNull();
  await act(async () => {
    trigger?.focus();
    trigger?.click();
    await tick();
  });
  expect(viewEl.querySelector("dialog")?.hasAttribute("open")).toBe(true);
  expect(accessibleName(document.activeElement)).toBe("Collection name");
  return trigger as HTMLButtonElement;
}

describe("dialog focus", () => {
  it("returns focus to the trigger when the close button closes the dialog", async () => {
    const { root, viewEl } = await mount();
    const trigger = await openCollectionDialog(viewEl);
    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>('button[aria-label="Close new collection"]')?.click();
      await tick();
    });
    expect(viewEl.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await act(async () => root.unmount());
  });

  it("returns focus to the trigger after Escape and after a backdrop click", async () => {
    const { root, viewEl } = await mount();
    let trigger = await openCollectionDialog(viewEl);
    await act(async () => {
      key(document.activeElement, "Escape");
      await tick();
    });
    expect(viewEl.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    trigger = await openCollectionDialog(viewEl);
    await act(async () => {
      viewEl
        .querySelector("dialog")
        ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      await tick();
    });
    expect(viewEl.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    await act(async () => root.unmount());
  });

  it("still returns focus to the trigger on the next open after a refused name", async () => {
    const { root, viewEl } = await mount();
    let trigger = await openCollectionDialog(viewEl);
    const input = document.activeElement as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "a:b");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });
    await act(async () => {
      key(input, "Enter");
      await tick();
    });
    expect(viewEl.querySelector("#fragments-collection-error")).not.toBeNull();
    await act(async () => {
      key(document.activeElement, "Escape");
      await tick();
    });
    expect(document.activeElement).toBe(trigger);
    // The refusal belongs to the closed session: the next form opens clean and
    // still knows its opener.
    // A stale error at mount pulls focus into the field before the dialog
    // records its opener (Chromium lays the closed form out), so the form must
    // already be clean when the dialog opens.
    const showModal = HTMLDialogElement.prototype.showModal;
    let staleAtOpen: boolean | null = null;
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      staleAtOpen = this.querySelector("#fragments-collection-error") !== null;
      showModal.call(this);
    };
    trigger = await openCollectionDialog(viewEl);
    HTMLDialogElement.prototype.showModal = showModal;
    expect(staleAtOpen).toBe(false);
    expect(viewEl.querySelector("#fragments-collection-error")).toBeNull();
    await act(async () => {
      key(document.activeElement, "Escape");
      await tick();
    });
    expect(document.activeElement).toBe(trigger);
    await act(async () => root.unmount());
  });

  it("returns focus to the editor when the palette is dismissed from it", async () => {
    const { root, viewEl } = await mount();
    const editor = viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
    await act(async () => {
      editor?.focus();
      editor?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
      await tick();
    });
    expect(accessibleName(document.activeElement)).toBe("Search commands and snippets");
    await act(async () => {
      key(document.activeElement, "Escape");
      await tick();
    });
    expect(viewEl.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(editor);
    await act(async () => root.unmount());
  });

  it("moves focus to the picked fragment's text after a palette pick", async () => {
    const { root, viewEl } = await mount();
    const opener = viewEl.querySelector<HTMLButtonElement>('button[aria-label="New collection"]');
    await act(async () => {
      opener?.focus();
      opener?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
      await tick();
    });
    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-palette-input");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "docker",
      );
      search?.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => {
      search?.dispatchEvent(enter);
      await tick();
    });
    // Focus lands in the text during this keydown; its default would type a newline.
    expect(enter.defaultPrevented).toBe(true);
    expect(viewEl.querySelector("dialog")).toBeNull();
    expect(viewEl.querySelector<HTMLInputElement>(".fragments-title-input")?.value).toBe(
      "Docker compose",
    );
    expect(accessibleName(document.activeElement)).toBe("Fragment text");
    await act(async () => root.unmount());
  });

  it("falls back to the list search when nothing in the view opened the dialog", async () => {
    const { root, viewEl } = await mount();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => {
      viewEl.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
      await tick();
    });
    expect(viewEl.querySelector("dialog")?.hasAttribute("open")).toBe(true);
    await act(async () => {
      key(document.activeElement, "Escape");
      await tick();
    });
    expect(accessibleName(document.activeElement)).toBe("Search fragments");
    await act(async () => root.unmount());
  });
});
