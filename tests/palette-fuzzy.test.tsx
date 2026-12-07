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

const note = `---\ntitle: Alpha Beta\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const type = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("the palette filter", () => {
  it("matches a title with skipped characters", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Alpha Beta.md", note, 1_000);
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

    await act(async () => {
      viewEl
        .querySelector<HTMLButtonElement>('button[aria-label="Command palette (Ctrl K)"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-palette-input");
    await act(async () => {
      type(input as HTMLInputElement, "alphabeta");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const options = [...viewEl.querySelectorAll(".fragments-palette button")].map(
      (button) => button.textContent,
    );
    expect(options.some((text) => text?.includes("Alpha Beta"))).toBe(true);
    // Matches are ranked, not recent, so the group is not called recent.
    expect(viewEl.querySelector("#fragments-palette-snippets")?.textContent).toBe("Snippets");
    expect(viewEl.querySelector(".fragments-palette-empty")).toBeNull();

    // No match: one line names the query, and the commands stay.
    await act(async () => {
      type(input as HTMLInputElement, "zzqx");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const empty = viewEl.querySelector(".fragments-palette-empty");
    expect(empty?.textContent).toBe("No snippets match “zzqx”");
    expect(empty?.getAttribute("role")).toBe("status");
    expect(viewEl.querySelector("#fragments-palette-snippets")).toBeNull();
    expect(viewEl.querySelector(".fragments-palette-results")?.textContent).toContain(
      "New snippet",
    );

    // Back to an empty query: recent snippets again.
    await act(async () => {
      type(input as HTMLInputElement, "");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(viewEl.querySelector("#fragments-palette-snippets")?.textContent).toBe(
      "Recent snippets",
    );
    expect(viewEl.querySelector(".fragments-palette-empty")).toBeNull();
    await act(async () => root.unmount());
  });
});
