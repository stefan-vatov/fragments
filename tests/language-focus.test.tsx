import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { LanguageChoice } from "../src/languages";
import { createTestVault } from "./vault";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Capture the suggester's pick callback: the stubbed popover cannot be driven,
// so the test plays the user's Enter on a suggestion through it.
const picks: Array<(choice: LanguageChoice) => void> = [];
vi.mock("../src/languages", async (original) => {
  const actual = await original<typeof import("../src/languages")>();
  class CapturingSuggest {
    constructor(_app: unknown, _input: HTMLInputElement, choose: (choice: LanguageChoice) => void) {
      picks.push(choose);
    }
    close(): void {}
  }
  return { ...actual, LanguageSuggest: CapturingSuggest };
});

const { AppShell } = await import("../src/app");
const { FragmentLibrary } = await import("../src/library");
const { findLanguage } = await import("../src/languages");

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;
const tick = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("language field focus", () => {
  it("keeps focus in the field after a suggestion changes the language", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    vault.addFile("Fragments/Note.md", note, 1_000);
    const library = new FragmentLibrary(vault.app, { folder: "Fragments" });
    await library.load();
    const plugin = {
      app: vault.app,
      library,
      settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
      subscribeSettings: () => () => undefined,
      settingsSnapshot: () => 0,
    } as unknown as import("../src/main").default;
    const viewEl = document.createElement("div");
    document.body.append(viewEl);
    const view = {
      containerEl: viewEl,
      contentEl: viewEl,
    } as unknown as import("../src/view").FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await tick();
    });
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-language-input");
    const python = findLanguage("python");
    expect(python).toBeDefined();
    await act(async () => {
      input?.focus();
      picks.at(-1)?.(python as LanguageChoice);
      await tick(80);
    });
    expect(vault.files.get("Fragments/Note.md")?.text).toMatch(/language: "?python/);
    const current = viewEl.querySelector<HTMLInputElement>("input.fragments-language-input");
    expect(current?.value).toBe("Python");
    expect(document.activeElement).toBe(current);
    expect(current).toBe(input);

    // Further picks reuse the field's one suggester; another instance would
    // stack a second live list on the same input.
    const created = picks.length;
    const rust = findLanguage("rust");
    await act(async () => {
      picks.at(-1)?.(rust as LanguageChoice);
      await tick(80);
    });
    expect(vault.files.get("Fragments/Note.md")?.text).toMatch(/language: "?rust/);
    expect(picks.length).toBe(created);
    await act(async () => {
      picks.at(-1)?.(python as LanguageChoice);
      await tick(80);
    });
    expect(vault.files.get("Fragments/Note.md")?.text).toMatch(/language: "?python/);
    expect(picks.length).toBe(created);
    await act(async () => root.unmount());
  });
});
