import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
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

const note = (title: string, body: string) =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${body}\n`;
const tick = (ms = 40): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("deleting the open fragment externally", () => {
  it("keeps the unsaved draft recoverable", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    vault.addFile("Fragments/A.md", note("Alpha", "Alpha body"), 1_000);
    vault.addFile("Fragments/B.md", note("Beta", "Beta body"), 2_000);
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
      await tick();
    });

    const editor = (): HTMLTextAreaElement | null =>
      viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")]
        .find((button) => button.textContent?.includes("Alpha"))
        ?.click();
      await tick();
    });
    await act(async () => {
      setter?.call(editor(), "Draft text");
      editor()?.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });

    await act(async () => {
      vault.files.delete("Fragments/A.md");
      library.remove("Fragments/A.md");
      await tick(120);
    });

    const recovered = viewEl.querySelector<HTMLTextAreaElement>(
      "textarea.fragments-recovered-text",
    );
    expect(recovered?.value).toBe("Draft text");
    // The banner sits under the editor header, so the title and toolbar stay put.
    const header = viewEl.querySelector(".fragments-editor-header");
    const banner = viewEl.querySelector(".fragments-recovered");
    // The status is the message alone, not the buttons whose label swaps.
    expect(banner?.querySelector('[role="status"]')?.textContent).toBe(
      "The unsaved draft of the deleted snippet “Alpha” was kept.",
    );
    expect(
      header && banner && header.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const copied: string[] = [];
    Object.assign(navigator, {
      clipboard: {
        writeText: async (text: string) => {
          copied.push(text);
        },
      },
    });
    const copy = [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) =>
        button.querySelector(".fragments-copy-label > :not([aria-hidden])")?.textContent ===
        "Copy draft",
    );
    await act(async () => {
      copy?.click();
      await tick();
    });
    expect(copied).toEqual(["Draft text"]);

    const dismiss = [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Dismiss",
    );
    await act(async () => {
      dismiss?.click();
      await tick();
    });
    expect(viewEl.querySelector("textarea.fragments-recovered-text")).toBeNull();

    // The dead note's draft no longer belongs to anything: Ctrl+S on a clean
    // note still confirms instead of going silent.
    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")]
        .find((button) => button.textContent?.includes("Beta"))
        ?.click();
      await tick();
    });
    const beta = vault.files.get("Fragments/B.md")?.text;
    await act(async () => {
      editor()?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
      await tick();
    });
    expect(viewEl.querySelector(".fragments-save-status")?.getAttribute("data-flash")).toBe("true");
    expect(viewEl.querySelector('[role="status"][aria-live="polite"]')?.textContent?.trim()).toBe(
      "Saved",
    );
    expect(vault.files.get("Fragments/B.md")?.text).toBe(beta);
    await act(async () => root.unmount());
  });

  it("names each queued draft's note and counts the queue, announcing the next draft", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    vault.addFile("Fragments/A.md", note("Alpha", "Alpha body"), 1_000);
    vault.addFile("Fragments/B.md", note("Beta", "Beta body"), 2_000);
    vault.addFile("Fragments/C.md", note("Gamma", "Gamma body"), 3_000);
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
      await tick();
    });
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    const draftAndDelete = async (title: string, path: string, text: string) => {
      await act(async () => {
        [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")]
          .find((button) => button.textContent?.includes(title))
          ?.click();
        await tick();
      });
      await act(async () => {
        const editor = viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
        setter?.call(editor, text);
        editor?.dispatchEvent(new Event("input", { bubbles: true }));
        await tick();
      });
      await act(async () => {
        vault.files.delete(path);
        library.remove(path);
        await tick(120);
      });
    };
    await draftAndDelete("Alpha", "Fragments/A.md", "Alpha draft");
    await draftAndDelete("Beta", "Fragments/B.md", "Beta draft");

    const status = () => viewEl.querySelector('.fragments-recovered [role="status"]');
    const kept = () =>
      viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-recovered-text");
    // The block names the note by its title, not its file name, above Gamma.
    expect(status()?.textContent).toBe(
      "The unsaved draft of the deleted snippet “Alpha” was kept. Draft 1 of 2.",
    );
    expect(status()?.getAttribute("aria-atomic")).toBe("true");
    expect(kept()?.value).toBe("Alpha draft");
    const region = status();

    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Dismiss")
        ?.click();
      await tick();
    });
    // The same live region now reads the next draft, so it is announced.
    expect(status()).toBe(region);
    expect(status()?.textContent).toBe("The unsaved draft of the deleted snippet “Beta” was kept.");
    expect(kept()?.value).toBe("Beta draft");
    await act(async () => root.unmount());
  });
});
