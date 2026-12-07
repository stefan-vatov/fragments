import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { createTestVault } from "./vault";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const note = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

// A ResizeObserver class that records what each window's observers watch.
const recorder = (observed: Element[]) =>
  class {
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
  };

describe("resizes in a popout window", () => {
  it("observes the view with the popout's own ResizeObserver", async () => {
    document.body.replaceChildren();
    // An observer from another window never reports this window's resizes
    // (Electron popouts): the main window's class must not be used.
    const mainObserved: Element[] = [];
    globalThis.ResizeObserver = recorder(mainObserved) as unknown as typeof ResizeObserver;
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const popout = frame.contentWindow as Window & typeof globalThis;
    const popoutObserved: Element[] = [];
    popout.ResizeObserver = recorder(popoutObserved) as unknown as typeof ResizeObserver;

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
    const viewEl = popout.document.createElement("div");
    popout.document.body.append(viewEl);
    const view = { containerEl: viewEl, contentEl: viewEl } as unknown as FragmentsView;
    const root = createRoot(viewEl);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(mainObserved).toEqual([]);
    expect(popoutObserved).toContain(viewEl);
    expect(popoutObserved).toContain(viewEl.querySelector(".fragments-results"));
    await act(async () => root.unmount());
  });
});
