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

const note = (title: string): string =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  vault.addFile("Fragments/Alpha.md", note("Alpha"), 1_000);
  vault.addFile("Fragments/Beta.md", note("Beta"), 2_000);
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
  return { root, viewEl };
};

const toggle = (viewEl: HTMLElement): HTMLButtonElement =>
  viewEl.querySelector<HTMLButtonElement>(".fragments-header-search-toggle") as HTMLButtonElement;
const isOpen = (viewEl: HTMLElement): boolean =>
  viewEl.querySelector(".fragments-header-search.is-open") !== null;
const key = async (target: Element, init: KeyboardEventInit): Promise<KeyboardEvent> => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  await act(async () => {
    target.dispatchEvent(event);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return event;
};

describe("header search", () => {
  it("starts as a button after the title and opens onto its field", async () => {
    const { root, viewEl } = await mount();
    expect(isOpen(viewEl)).toBe(false);
    expect(toggle(viewEl).getAttribute("aria-expanded")).toBe("false");
    expect(toggle(viewEl).getAttribute("aria-keyshortcuts")).toBe("/");
    await act(async () => toggle(viewEl).click());
    expect(isOpen(viewEl)).toBe(true);
    expect(accessibleName(document.activeElement)).toBe("Search all snippets by title or tag");
    await act(async () => root.unmount());
  });

  it("opens on / from outside a text field without typing it, and Escape returns there", async () => {
    const { root, viewEl } = await mount();
    const row = viewEl.querySelector<HTMLElement>('.fragments-result[tabindex="0"]') as HTMLElement;
    row.focus();
    const slash = await key(row, { key: "/" });
    expect(slash.defaultPrevented).toBe(true);
    expect(isOpen(viewEl)).toBe(true);
    const input = document.activeElement as HTMLInputElement;
    expect(accessibleName(input)).toBe("Search all snippets by title or tag");
    expect(input.value).toBe("");
    await key(input, { key: "Escape" });
    expect(isOpen(viewEl)).toBe(false);
    expect(document.activeElement).toBe(row);
    await act(async () => root.unmount());
  });

  it("leaves / typed into the snippet text alone", async () => {
    const { root, viewEl } = await mount();
    const text = viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor");
    expect(text).not.toBeNull();
    text?.focus();
    const slash = await key(text as HTMLTextAreaElement, { key: "/" });
    expect(slash.defaultPrevented).toBe(false);
    expect(isOpen(viewEl)).toBe(false);
    expect(document.activeElement).toBe(text);
    await act(async () => root.unmount());
  });

  it("closes when focus leaves it and opens again when tabbed into", async () => {
    const { root, viewEl } = await mount();
    const title = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    await act(async () => toggle(viewEl).click());
    await act(async () => {
      title?.focus();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(isOpen(viewEl)).toBe(false);
    // Tab from the title: the button takes focus with the title as the previous element.
    await act(async () => toggle(viewEl).focus());
    expect(isOpen(viewEl)).toBe(true);
    expect(accessibleName(document.activeElement)).toBe("Search all snippets by title or tag");
    await act(async () => root.unmount());
  });
});
