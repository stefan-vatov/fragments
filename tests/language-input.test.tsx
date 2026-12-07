import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { notices } from "./obsidian-stub";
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

describe("language input", () => {
  it("reports an unknown language instead of silently reverting", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    notices.length = 0;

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

    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-language-input");
    expect(input).not.toBeNull();
    expect(input?.value).toBe("Plain text");
    await act(async () => {
      (input as HTMLInputElement).focus();
      type(input as HTMLInputElement, "pythn");
      (input as HTMLInputElement).blur();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    // The note shows in the view as a polite status, not as an Obsidian notice
    // in whichever window last had focus.
    const toast = viewEl.querySelector(".fragments-toast");
    expect(toast?.getAttribute("role")).toBe("status");
    expect(toast?.getAttribute("data-tone")).toBe("info");
    // A full sentence, ending with a full stop like every other message.
    expect(toast?.querySelector("span")?.textContent).toBe("Unknown language: pythn.");
    expect(notices).toEqual([]);
    expect(input?.value).toBe("Plain text");
    await act(async () => root.unmount());
  });

  it("commits the typed language on Enter and reports an unknown one", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    notices.length = 0;
    const { app, addFile, files } = createTestVault();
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
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-language-input");
    const enter = async (value: string): Promise<void> => {
      await act(async () => {
        input?.focus();
        type(input as HTMLInputElement, value);
        input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    };
    await enter("klingon");
    expect(viewEl.querySelector(".fragments-toast span")?.textContent).toBe(
      "Unknown language: klingon.",
    );
    expect(input?.value).toBe("Plain text");
    expect(document.activeElement).toBe(input);

    await enter("c++");
    expect(input?.value).toBe("C++");
    expect(files.get("Fragments/Note.md")?.text).toContain('language: "cpp"');
    await act(async () => {
      input?.blur();
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(notices).toEqual([]);
    await act(async () => root.unmount());
  });

  it("cancels a typed language on Escape and keeps focus", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    notices.length = 0;
    const { app, addFile, files } = createTestVault();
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
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-language-input");
    await act(async () => {
      input?.focus();
      type(input as HTMLInputElement, "py");
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(input?.value).toBe("Plain text");
    expect(document.activeElement).toBe(input);
    await act(async () => {
      input?.blur();
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(files.get("Fragments/Note.md")?.text).toContain('language: "plaintext"');
    expect(notices).toEqual([]);
    expect(viewEl.querySelector(".fragments-toast")).toBeNull();
    await act(async () => root.unmount());
  });
});
