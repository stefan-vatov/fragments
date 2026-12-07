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

const note = (title: string, starred = false) =>
  `---\ntitle: ${title}\ntags: []\nstarred: ${starred}\nlanguage: "plaintext"\n---\n\n${title} body\n`;

const tick = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("mobile pane focus", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
  });

  it("moves focus into the pane that is shown", async () => {
    const { app, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 2_000);
    addFile("Fragments/Beta.md", note("Beta", true), 1_000);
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
    // The pane layout follows the leaf width, not the window.
    Object.defineProperty(viewEl, "clientWidth", { value: 400, configurable: true });
    document.body.append(viewEl);
    const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await tick();
    });

    const button = (label: string): HTMLButtonElement | undefined =>
      [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find((item) =>
        item.textContent?.includes(label),
      );

    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>(".fragments-result")?.click();
      await tick();
    });
    expect(document.activeElement).toBe(viewEl.querySelector('input[aria-label="Fragment title"]'));

    await act(async () => {
      viewEl
        .querySelector<HTMLButtonElement>('button[aria-label="Back to fragment list"]')
        ?.click();
      await tick();
    });
    expect(document.activeElement).toBe(viewEl.querySelector(".fragments-result.is-selected"));

    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')?.click();
      await tick();
    });
    expect(document.activeElement).toBe(viewEl.querySelector(".fragments-navigation button"));

    await act(async () => {
      button("Starred")?.click();
      await tick();
    });
    expect(document.activeElement).toBe(
      viewEl.querySelector('input[aria-label="Search fragments"]'),
    );
    await act(async () => root.unmount());
  });

  it("keeps arrow navigation inside the list until a row is opened", async () => {
    const { app, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 3_000);
    addFile("Fragments/Beta.md", note("Beta"), 2_000);
    addFile("Fragments/Gamma.md", note("Gamma"), 1_000);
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
    Object.defineProperty(viewEl, "clientWidth", { value: 400, configurable: true });
    document.body.append(viewEl);
    const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await tick();
    });
    const rows = (): HTMLButtonElement[] => [
      ...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result"),
    ];
    const listPane = (): Element | null => viewEl.querySelector(".fragments-list-pane");
    const editorPane = (): Element | null => viewEl.querySelector(".fragments-editor-pane");
    expect(listPane()?.classList.contains("mobile-active")).toBe(true);

    for (const key of ["ArrowDown", "End", "Home"]) {
      await act(async () => {
        if (!viewEl.contains(document.activeElement)) rows()[0]?.focus();
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
        await tick(40);
      });
      expect(listPane()?.classList.contains("mobile-active")).toBe(true);
      expect(editorPane()?.classList.contains("mobile-active")).toBe(false);
      expect(document.activeElement?.classList.contains("fragments-result")).toBe(true);
    }
    expect(viewEl.querySelector(".fragments-result.is-selected")?.textContent).toContain("Alpha");

    await act(async () => {
      rows()[1]?.click();
      await tick();
    });
    expect(editorPane()?.classList.contains("mobile-active")).toBe(true);
    await act(async () => root.unmount());
  });
});
