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

const type = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("list search", () => {
  it("offers a clear button once a query is typed", async () => {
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

    const input = viewEl.querySelector<HTMLInputElement>('input[aria-label="Search fragments"]');
    expect(input).not.toBeNull();
    await act(async () => {
      type(input as HTMLInputElement, "note");
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect((input as HTMLInputElement).value).toBe("note");

    const clear = viewEl.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
    expect(clear).not.toBeNull();
    await act(async () => {
      clear?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect((input as HTMLInputElement).value).toBe("");
    await act(async () => root.unmount());
  });

  it("clears on escape, refocuses after clear and reaches the results", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Note.md", note, 2_000);
    addFile("Fragments/Other.md", note.replace("title: Note", "title: Other"), 1_000);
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
    const input = viewEl.querySelector<HTMLInputElement>(
      'input[aria-label="Search fragments"]',
    ) as HTMLInputElement;
    const press = async (target: Element, key: string): Promise<boolean> => {
      let allowed = true;
      await act(async () => {
        allowed = target.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      return allowed;
    };
    const selectedTitle = (): string | null | undefined =>
      viewEl.querySelector(".fragments-result.is-selected .fragments-result-name")?.textContent;

    // Escape with a query clears it and keeps focus in the field.
    await act(async () => {
      input.focus();
      type(input, "oth");
    });
    await press(input, "Escape");
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);

    // The clear button empties the field and puts focus back in it.
    await act(async () => type(input, "oth"));
    const clear = viewEl.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
    await act(async () => {
      clear?.focus();
      clear?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(clear?.disabled).toBe(true);

    // Escape on an empty field, ArrowDown and Enter move to the selected row
    // without opening another fragment.
    const before = selectedTitle();
    await press(input, "Escape");
    expect(document.activeElement?.classList.contains("fragments-result")).toBe(true);
    expect(selectedTitle()).toBe(before);
    for (const key of ["ArrowDown", "Enter"]) {
      await act(async () => input.focus());
      expect(await press(input, key)).toBe(false);
      expect(document.activeElement?.classList.contains("fragments-result")).toBe(true);
      expect(selectedTitle()).toBe(before);
    }

    // Enter on a row opens it and moves on to its text.
    const other = [...viewEl.querySelectorAll<HTMLElement>(".fragments-result")].find((row) =>
      row.textContent?.includes("Other"),
    ) as HTMLElement;
    await act(async () => other.focus());
    expect(await press(other, "Enter")).toBe(false);
    expect(selectedTitle()).toBe("Other");
    expect(document.activeElement).toBe(viewEl.querySelector("textarea.fragments-editor"));
    await act(async () => root.unmount());
  });
});
