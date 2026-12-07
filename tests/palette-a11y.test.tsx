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

describe("command palette", () => {
  it("labels the search input for assistive technology", async () => {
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
    });

    await act(async () => {
      viewEl
        .querySelector<HTMLButtonElement>('button[aria-label="Command palette (Ctrl K)"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(viewEl.querySelector(".fragments-palette")).not.toBeNull();
    expect(viewEl.querySelector("input.fragments-palette-input")).not.toBeNull();
    await act(async () => root.unmount());
  });

  it("is a combobox whose options follow the arrow keys", async () => {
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
    });
    await act(async () => {
      viewEl
        .querySelector<HTMLButtonElement>('button[aria-label="Command palette (Ctrl K)"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const input = viewEl.querySelector<HTMLInputElement>(
      "input.fragments-palette-input",
    ) as HTMLInputElement;
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    const listbox = viewEl.querySelector(`#${input.getAttribute("aria-controls")}`);
    expect(listbox?.getAttribute("role")).toBe("listbox");
    const options = [...(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    expect(options.map((option) => option.textContent)).toEqual(["Note", "New snippet"]);
    // Options never take focus: the field keeps it while the arrows move.
    expect(options.every((option) => option.tabIndex === -1)).toBe(true);
    const groups = [...(listbox?.querySelectorAll('[role="group"]') ?? [])].map(
      (group) => viewEl.querySelector(`#${group.getAttribute("aria-labelledby")}`)?.textContent,
    );
    expect(groups).toEqual(["Recent snippets", "Commands"]);
    const active = (): HTMLElement | null =>
      viewEl.querySelector(`#${input.getAttribute("aria-activedescendant")}`);
    expect(active()?.textContent).toBe("Note");
    expect(active()?.getAttribute("aria-selected")).toBe("true");
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    });
    expect(active()?.textContent).toBe("New snippet");
    expect(options[0]?.getAttribute("aria-selected")).toBe("false");
    expect(document.activeElement).toBe(input);
    await act(async () => root.unmount());
  });
});
