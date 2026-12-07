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

const note = `---\ntitle: Alpha\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  vault.addFile("Fragments/Alpha.md", note, 1_000);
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
  return { root, viewEl, vault };
};

describe("title field", () => {
  it("cancels the edit on Escape instead of committing it", async () => {
    const { root, viewEl, vault } = await mount();
    const input = viewEl.querySelector<HTMLInputElement>('input[aria-label="Fragment title"]');
    expect(input).not.toBeNull();

    await act(async () => {
      (input as HTMLInputElement).focus();
      (input as HTMLInputElement).value = "Renamed by accident";
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect((input as HTMLInputElement).value).toBe("Alpha");
    expect([...vault.files.keys()]).toEqual(["Fragments/Alpha.md"]);
    // Escape cancels the edit in place; it does not drop focus to <body>.
    expect(document.activeElement).toBe(input);
    await act(async () => root.unmount());
  });

  it("commits on Enter and moves focus to the fragment text", async () => {
    const { root, viewEl, vault } = await mount();
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    const input = viewEl.querySelector<HTMLInputElement>('input[aria-label="Fragment title"]');
    await act(async () => {
      input?.focus();
      (input as HTMLInputElement).value = "Beta";
      input?.dispatchEvent(enter);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    // Focus moves into the text during the keydown; its default would type a newline.
    expect(enter.defaultPrevented).toBe(true);
    expect([...vault.files.keys()]).toEqual(["Fragments/Beta.md"]);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Fragment text");
    await act(async () => root.unmount());
  });
});
