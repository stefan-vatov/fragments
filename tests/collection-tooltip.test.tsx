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

describe("collection select", () => {
  it("exposes the full collection path as a tooltip", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Work/Project/Note.md", note, 1_000);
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

    const select = viewEl.querySelector<HTMLSelectElement>("select.fragments-collection-select");
    expect(select).not.toBeNull();
    expect(select?.value).toBe("Work/Project");
    expect(select?.getAttribute("title")).toBe("Work/Project");
    const option = [...(select?.options ?? [])].find((item) => item.value === "Work/Project");
    expect(option?.getAttribute("title")).toBe("Work/Project");
    await act(async () => root.unmount());
  });
});

describe("nested collections in the sidebar", () => {
  it("show the leaf name indented by depth and keep the path in the name", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Work/Project/Note.md", note, 1_000);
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
    const row = (path: string): HTMLButtonElement | null =>
      viewEl.querySelector<HTMLButtonElement>(`.fragments-navigation [data-collection="${path}"]`);
    const parent = row("Work");
    const child = row("Work/Project");
    expect(parent?.style.getPropertyValue("--frag-depth")).toBe("0");
    expect(child?.style.getPropertyValue("--frag-depth")).toBe("1");
    // Visible text is the leaf; the row is named by its full path and count.
    expect(child?.querySelector("span:not([hidden])")?.textContent).toBe("Project");
    const name = (child?.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => viewEl.ownerDocument.getElementById(id)?.textContent)
      .join(" ");
    expect(name).toBe("Work/Project 1");
    expect(child?.title).toBe("Work/Project");
    expect(parent?.title).toBe("");
    await act(async () => root.unmount());
  });
});
