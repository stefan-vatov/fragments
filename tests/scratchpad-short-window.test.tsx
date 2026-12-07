import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
const originalHeight = window.innerHeight;
const setHeight = (height: number): void => {
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
};
const resize = async (height: number): Promise<void> => {
  await act(async () => {
    setHeight(height);
    window.dispatchEvent(new Event("resize"));
  });
};

const mount = async (stored = { open: true, chosen: false }) => {
  const { app, addFile } = createTestVault();
  addFile("Fragments/Alpha.md", "Alpha body\n", 1_000);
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
  // What the view keeps: the remembered preference and whether the user chose it.
  const remembered: boolean[] = [];
  const view = {
    containerEl: viewEl,
    contentEl: viewEl,
    readScratchOpen: () => stored.open,
    readScratchChosen: () => stored.chosen,
    rememberScratchOpen: (open: boolean) => remembered.push(open),
  } as unknown as FragmentsView;
  const root = createRoot(viewEl);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    await tick();
  });
  const pad = (): Element | null => viewEl.querySelector(".fragments-scratchpad");
  const toggle = async (): Promise<void> => {
    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>('button[aria-label="Scratchpad"]')?.click();
      await tick();
    });
  };
  return { root, viewEl, pad, toggle, remembered };
};

describe("scratchpad in a short window", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
  });
  afterEach(() => setHeight(originalHeight));

  it("starts collapsed and follows resizes without changing the preference", async () => {
    setHeight(480);
    const { root, viewEl, pad, remembered } = await mount();
    expect(pad()).toBeNull();
    expect(
      viewEl.querySelector('button[aria-label="Scratchpad"]')?.getAttribute("aria-pressed"),
    ).toBe("false");
    await resize(900);
    expect(pad()).not.toBeNull();
    await resize(500);
    expect(pad()).toBeNull();
    expect(remembered).toEqual([]);
    await act(async () => root.unmount());
  });

  it("keeps the pad the user opened in a short window", async () => {
    setHeight(480);
    const { root, pad, toggle, remembered } = await mount();
    await toggle();
    expect(pad()).not.toBeNull();
    expect(remembered).toEqual([true]);
    await resize(900);
    await resize(400);
    expect(pad()).not.toBeNull();
    await act(async () => root.unmount());
  });

  it("keeps the pad the user closed in a tall window closed", async () => {
    setHeight(900);
    const { root, pad, toggle } = await mount();
    expect(pad()).not.toBeNull();
    await toggle();
    expect(pad()).toBeNull();
    await resize(400);
    await resize(900);
    expect(pad()).toBeNull();
    await act(async () => root.unmount());
  });

  it("honours a choice made earlier in the session", async () => {
    setHeight(400);
    const { root, pad } = await mount({ open: true, chosen: true });
    expect(pad()).not.toBeNull();
    await act(async () => root.unmount());
  });

  it("never collapses the pad while it holds focus", async () => {
    setHeight(900);
    const { root, viewEl, pad } = await mount();
    const text = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-scratchpad-editor")!;
    text.focus();
    await resize(400);
    expect(pad()).not.toBeNull();
    expect(document.activeElement).toBe(text);
    // Once focus is elsewhere, the next resize collapses it.
    viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor")?.focus();
    await resize(410);
    expect(pad()).toBeNull();
    expect(document.activeElement).toBe(viewEl.querySelector("textarea.fragments-editor"));
    await act(async () => root.unmount());
  });
});
