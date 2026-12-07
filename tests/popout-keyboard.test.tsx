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
const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// The view in a popout: its nodes belong to another window's realm.
const mountInPopout = async () => {
  document.body.replaceChildren();
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const popout = frame.contentWindow as Window & typeof globalThis;
  popout.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  // The test setup patches the main window's dialog only.
  popout.HTMLDialogElement.prototype.showModal = function (): void {
    this.setAttribute("open", "");
  };
  popout.HTMLDialogElement.prototype.close = function (): void {
    this.removeAttribute("open");
  };
  const { app, files, addFile } = createTestVault();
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
  const viewEl = popout.document.createElement("div");
  popout.document.body.append(viewEl);
  const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
  const root = createRoot(viewEl);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    await tick(20);
  });
  return { popout, viewEl, root, files };
};

const press = (target: EventTarget, init: KeyboardEventInit): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
};

describe("keyboard shortcuts in a popout window", () => {
  it("saves only the scratchpad for ctrl+s typed in the scratchpad", async () => {
    const { popout, viewEl, root, files } = await mountInPopout();
    const editor = viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(
        popout.HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      setValue?.call(editor, "MY DRAFT");
      editor?.dispatchEvent(new popout.Event("input", { bubbles: true }));
    });
    const pad = viewEl.querySelector<HTMLTextAreaElement>(".fragments-scratchpad-editor");
    expect(pad).not.toBeNull();
    await act(async () => {
      pad?.focus();
      press(pad as HTMLTextAreaElement, { key: "s", ctrlKey: true });
      await tick(20);
    });
    // The fragment's autosave waits 700 ms; nothing may have written it yet.
    expect(files.get("Fragments/Note.md")?.text).not.toContain("MY DRAFT");
    await act(async () => root.unmount());
  });

  it("ignores keys aimed at the popout outside the view", async () => {
    const { popout, viewEl, root } = await mountInPopout();
    const outside = popout.document.createElement("div");
    popout.document.body.append(outside);
    await act(async () => {
      press(outside, { key: "k", ctrlKey: true });
      await tick(10);
    });
    expect(viewEl.querySelector(".fragments-palette")).toBeNull();
    await act(async () => {
      press(viewEl, { key: "k", ctrlKey: true });
      await tick(10);
    });
    expect(viewEl.querySelector(".fragments-palette")).not.toBeNull();
    await act(async () => root.unmount());
  });
});
