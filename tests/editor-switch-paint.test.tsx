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

const alpha = `---\ntitle: Alpha\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nAlpha body\n`;
const beta = `---\ntitle: Beta\ntags: []\nstarred: false\nlanguage: "javascript"\n---\n\nconst beta = 1;\n`;

const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("switching fragments", () => {
  it("paints the new body, highlighted, without waiting for the typing pause", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", alpha, 2_000);
    addFile("Fragments/Beta.md", beta, 1_000);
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
      await tick(20);
    });
    const code = (): Element | null => viewEl.querySelector(".fragments-highlight-editor code");
    const row = (title: string): HTMLButtonElement | undefined =>
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")].find((button) =>
        button.textContent?.includes(title),
      );
    expect(code()?.textContent).toBe("Alpha body\n\n");

    // Well inside the 100 ms recolouring pause: the overlay must not keep the
    // previous fragment's text beside the new title.
    await act(async () => {
      row("Beta")?.click();
      await tick(10);
    });
    expect(viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor")?.value).toBe(
      "const beta = 1;\n",
    );
    expect(code()?.textContent).toBe("const beta = 1;\n\n");
    expect(code()?.querySelector(".hljs-keyword")?.textContent).toBe("const");
    await act(async () => root.unmount());
  });
});
