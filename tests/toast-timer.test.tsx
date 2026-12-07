import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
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

// A failed copy raises the view's error toast.
const mountWithFailedCopy = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => Promise.reject(new Error("Clipboard is blocked")) },
  });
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
  } as unknown as FragmentsPlugin;
  const viewEl = document.createElement("div");
  document.body.append(viewEl);
  const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
  const root = createRoot(viewEl);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  vi.useFakeTimers();
  await act(async () => {
    viewEl.querySelector<HTMLButtonElement>('button[aria-label="Copy fragment"]')?.click();
  });
  const toast = (): HTMLElement | null => viewEl.querySelector(".fragments-toast");
  const advance = async (ms: number): Promise<void> => {
    await act(async () => {
      vi.advanceTimersByTime(ms);
    });
  };
  return { root, toast, advance, viewEl };
};

afterEach(() => {
  vi.useRealTimers();
});

describe("the in-view toast", () => {
  it("pauses its timer while hovered and leaves with an exit state", async () => {
    const ui = await mountWithFailedCopy();
    expect(ui.toast()?.getAttribute("role")).toBe("alert");
    expect(ui.toast()?.textContent).toContain("Clipboard is blocked");

    await act(async () => {
      ui.toast()?.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
    await ui.advance(15_000);
    expect(ui.toast()?.getAttribute("data-state")).toBe("open");

    await act(async () => {
      ui.toast()?.dispatchEvent(
        new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }),
      );
    });
    // The clock resumes with the time that was left, not from zero.
    await ui.advance(9_000);
    expect(ui.toast()?.getAttribute("data-state")).toBe("open");
    await ui.advance(1_100);
    // Closing: still mounted for its exit transition, no longer an alert.
    expect(ui.toast()?.getAttribute("data-state")).toBe("closing");
    expect(ui.toast()?.getAttribute("role")).toBeNull();
    await ui.advance(200);
    expect(ui.toast()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  it("takes its own row above the footer beside an open fragment", async () => {
    const ui = await mountWithFailedCopy();
    const toast = ui.toast();
    expect(toast?.dataset.placement).toBe("editor");
    expect(toast?.parentElement?.classList.contains("fragments-fragment-content")).toBe(true);
    expect(toast?.nextElementSibling?.classList.contains("fragments-editor-footer")).toBe(true);
    await act(async () => ui.root.unmount());
  });

  it("pauses while focus is inside it", async () => {
    const ui = await mountWithFailedCopy();
    const dismiss = ui.toast()?.querySelector("button");
    await act(async () => dismiss?.focus());
    await ui.advance(20_000);
    expect(ui.toast()?.getAttribute("data-state")).toBe("open");
    await act(async () => dismiss?.blur());
    await ui.advance(10_100);
    expect(ui.toast()?.getAttribute("data-state")).toBe("closing");
    await act(async () => ui.root.unmount());
  });

  it("hands focus back when dismissed from the keyboard", async () => {
    const ui = await mountWithFailedCopy();
    const text = ui.viewEl.querySelector<HTMLTextAreaElement>("textarea.fragments-editor");
    const dismiss = ui.toast()?.querySelector("button");
    // Focus arrives from the text, as it would with Tab.
    await act(async () => text?.focus());
    await act(async () => dismiss?.focus());
    await act(async () => dismiss?.click());
    expect(ui.toast()?.getAttribute("data-state")).toBe("closing");
    expect(document.activeElement).toBe(text);
    await ui.advance(200);
    expect(document.activeElement).toBe(text);
    await act(async () => ui.root.unmount());
  });
});
