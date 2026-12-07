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

const note = `---\ntitle: Note\ntags: [work]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("sidebar section labels", () => {
  it("are headings so the navigation has an outline", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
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
    const viewEl = document.createElement("div");
    document.body.append(viewEl);
    const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const headings = [...viewEl.querySelectorAll(".fragments-navigation h2")].map(
      (element) => element.textContent,
    );
    expect(headings).toEqual(["Quick access", "Collections", "Tags"]);

    // One tab stop: the current scope. Arrows, Home and End move inside.
    const buttons = (): HTMLButtonElement[] => [
      ...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-navigation button"),
    ];
    const stops = (): string[] =>
      buttons()
        .filter((button) => button.tabIndex === 0)
        .map((button) => button.textContent ?? "");
    expect(stops()).toEqual(["All snippets1"]);
    const press = async (key: string): Promise<void> => {
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      });
    };
    await act(async () => buttons()[0]?.focus());
    await press("ArrowDown");
    expect(document.activeElement?.textContent).toBe("Starred0");
    await press("End");
    expect(document.activeElement).toBe(buttons().at(-1));
    await press("Home");
    expect(document.activeElement).toBe(buttons()[0]);
    await press("ArrowUp");
    expect(document.activeElement).toBe(buttons()[0]);
    // The section's + button is reachable with the arrows, not with Tab.
    const add = viewEl.querySelector<HTMLButtonElement>('button[aria-label="New collection"]');
    expect(add?.tabIndex).toBe(-1);
    await act(async () => {
      buttons()[1]?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(stops()).toEqual(["Starred0"]);
    await act(async () => root.unmount());
  });
});
