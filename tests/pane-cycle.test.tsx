import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it } from "vitest";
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

const tick = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const mount = async (width?: number) => {
  const { app, addFile } = createTestVault();
  addFile("Fragments/Alpha.md", "Alpha body\n", 2_000);
  addFile("Fragments/Beta.md", "Beta body\n", 1_000);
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
  if (width) Object.defineProperty(viewEl, "clientWidth", { value: width, configurable: true });
  document.body.append(viewEl);
  // Obsidian's active view is this one, so a key at the body belongs to it.
  const view = {
    containerEl: viewEl,
    contentEl: viewEl,
    app: { workspace: { getActiveViewOfType: () => view } },
  } as unknown as FragmentsView;
  const root = createRoot(viewEl);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    await tick();
  });
  const f6 = async (shiftKey = false): Promise<boolean> => {
    let unhandled = true;
    await act(async () => {
      const target = document.activeElement ?? document.body;
      unhandled = target.dispatchEvent(
        new KeyboardEvent("keydown", { key: "F6", shiftKey, bubbles: true, cancelable: true }),
      );
    });
    return unhandled;
  };
  const at = <E extends Element = HTMLElement>(selector: string): E | null =>
    viewEl.querySelector<E>(selector);
  return { root, viewEl, f6, at };
};

describe("F6 pane cycling", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
  });

  it("moves through navigation, list, editor and scratchpad and wraps", async () => {
    const { root, f6, at } = await mount();
    at<HTMLElement>("input.fragments-title-input")?.focus();

    expect(await f6()).toBe(false);
    expect(document.activeElement).toBe(at("textarea.fragments-scratchpad-editor"));
    await f6();
    expect(document.activeElement).toBe(at('.fragments-navigation [aria-current="page"]'));
    await f6();
    expect(document.activeElement).toBe(at(".fragments-result.is-selected"));
    await f6();
    expect(document.activeElement).toBe(at("textarea.fragments-editor"));

    // Shift+F6 goes back the same way.
    await f6(true);
    expect(document.activeElement).toBe(at(".fragments-result.is-selected"));
    await f6(true);
    expect(document.activeElement).toBe(at('.fragments-navigation [aria-current="page"]'));
    await f6(true);
    expect(document.activeElement).toBe(at("textarea.fragments-scratchpad-editor"));
    await act(async () => root.unmount());
  });

  it("skips the closed scratchpad and starts from the body at either end", async () => {
    const { root, f6, at } = await mount();
    await act(async () => {
      at<HTMLButtonElement>('button[aria-label="Scratchpad"]')?.click();
    });
    expect(at(".fragments-scratchpad")).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();

    await f6(true);
    expect(document.activeElement).toBe(at("textarea.fragments-editor"));
    await f6();
    expect(document.activeElement).toBe(at('.fragments-navigation [aria-current="page"]'));
    (document.activeElement as HTMLElement | null)?.blur();
    await f6();
    expect(document.activeElement).toBe(at('.fragments-navigation [aria-current="page"]'));
    await act(async () => root.unmount());
  });

  it("shows the pane it moves to in the single-pane layout", async () => {
    const { root, f6, at } = await mount(400);
    at<HTMLElement>(".fragments-result.is-selected")?.focus();
    expect(at(".fragments-list-pane")?.classList.contains("mobile-active")).toBe(true);

    await f6();
    expect(at(".fragments-editor-pane")?.classList.contains("mobile-active")).toBe(true);
    expect(document.activeElement).toBe(at("textarea.fragments-editor"));
    await f6();
    expect(document.activeElement).toBe(at("textarea.fragments-scratchpad-editor"));
    await f6();
    expect(at(".fragments-sidebar")?.classList.contains("mobile-active")).toBe(true);
    expect(document.activeElement).toBe(at('.fragments-navigation [aria-current="page"]'));
    await f6(true);
    expect(at(".fragments-editor-pane")?.classList.contains("mobile-active")).toBe(true);
    expect(document.activeElement).toBe(at("textarea.fragments-scratchpad-editor"));
    await act(async () => root.unmount());
  });

  it("leaves the key alone while a dialog is open", async () => {
    const { root, f6, at } = await mount();
    await act(async () => {
      at<HTMLButtonElement>('button[aria-label^="Command palette"]')?.click();
    });
    const field = at("input.fragments-palette-input");
    expect(document.activeElement).toBe(field);
    expect(await f6()).toBe(true);
    expect(document.activeElement).toBe(field);
    await act(async () => root.unmount());
  });
});
