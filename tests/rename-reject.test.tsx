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

const note = (title: string): string =>
  `---\ntitle: ${JSON.stringify(title)}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${title} body.\n`;

const titleInput = (host: HTMLElement): HTMLInputElement | null =>
  host.querySelector<HTMLInputElement>("input.fragments-title-input");

const setTitle = async (input: HTMLInputElement, value: string): Promise<void> => {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setValue?.call(input, value);
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

describe("rejected rename", () => {
  it("restores the title input when the rename is refused", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();

    const { app, files, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 2_000);
    addFile("Fragments/Beta.md", note("Beta"), 1_000);

    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();

    const plugin = {
      app,
      library,
      settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
      subscribeSettings: () => () => undefined,
      settingsSnapshot: () => 0,
    } as unknown as FragmentsPlugin;
    const view = {
      containerEl: document.body,
      contentEl: document.createElement("div"),
    } as unknown as FragmentsView;

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    });

    const input = titleInput(host);
    expect(input?.value).toBe("Alpha");

    await setTitle(input!, "_fragments-scratchpad");

    expect(titleInput(host)?.value).toBe("Alpha");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "That title is reserved for the scratchpad.",
    );
    expect(files.get("Fragments/Alpha.md")?.text).toContain('title: "Alpha"');
    expect(files.get("Fragments/Beta.md")?.text).toContain('title: "Beta"');

    // The field shows the saved title again, so the footer reports the saved
    // state at once; the alert alone carries the refusal. An unpersisted
    // title is never shown beside "Saved".
    const footerStatus = (): string | null | undefined =>
      host.querySelector(".fragments-save-status")?.textContent;
    const footerButton = (): string | null | undefined =>
      host.querySelector(".fragments-editor-footer button")?.textContent;
    expect(footerStatus()).toMatch(/^Saved · edited /);

    await setTitle(titleInput(host)!, "   ");
    expect(titleInput(host)?.value).toBe("Alpha");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Enter a title.");
    expect(footerStatus()).toMatch(/^Saved · edited /);
    const editor = host.querySelector<HTMLTextAreaElement>(".fragments-editor")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
        editor,
        "Alpha body, edited.\n",
      );
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(footerStatus()).toBe("Unsaved");
    expect(footerButton()).toBe("Save");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
    });
    expect(files.get("Fragments/Alpha.md")?.text).toContain("Alpha body, edited.");
    expect(footerStatus()).toMatch(/^Saved · edited /);
    expect(footerButton()).toBeUndefined();
    await act(async () => root.unmount());
  });
});

describe("rename to a taken title", () => {
  it("names the numbered title the note was given", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, files, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 2_000);
    addFile("Fragments/Beta.md", note("Beta"), 1_000);
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();
    const plugin = {
      app,
      library,
      settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
      subscribeSettings: () => () => undefined,
      settingsSnapshot: () => 0,
    } as unknown as FragmentsPlugin;
    const view = {
      containerEl: document.body,
      contentEl: document.createElement("div"),
    } as unknown as FragmentsView;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    });

    await setTitle(titleInput(host)!, "Beta");

    expect(titleInput(host)?.value).toBe("Beta (1)");
    expect(files.get("Fragments/Beta (1).md")?.text).toContain('title: "Beta (1)"');
    expect(files.get("Fragments/Beta.md")?.text).toContain('title: "Beta"');
    expect(host.querySelector(".fragments-toast")?.textContent).toContain(
      "“Beta” is taken, so this note is titled “Beta (1)”.",
    );
    await act(async () => root.unmount());
  });
});

describe("move into a collection that has the title", () => {
  const mount = async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, files, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 2_000);
    addFile("Fragments/Target/Alpha.md", note("Alpha"), 1_000);
    addFile("Fragments/Free/Gamma.md", note("Gamma"), 500);
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();
    const plugin = {
      app,
      library,
      settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
      subscribeSettings: () => () => undefined,
      settingsSnapshot: () => 0,
    } as unknown as FragmentsPlugin;
    const view = {
      containerEl: document.body,
      contentEl: document.createElement("div"),
    } as unknown as FragmentsView;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
    });
    const moveTo = async (collection: string): Promise<void> => {
      const select = host.querySelector<HTMLSelectElement>("select.fragments-collection-select")!;
      await act(async () => {
        select.value = collection;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    };
    return { files, host, root, moveTo };
  };

  it("names the numbered title the note was given", async () => {
    const { files, host, root, moveTo } = await mount();
    expect(titleInput(host)?.value).toBe("Alpha");

    await moveTo("Target");

    expect(files.get("Fragments/Target/Alpha (1).md")?.text).toContain('title: "Alpha (1)"');
    expect(titleInput(host)?.value).toBe("Alpha (1)");
    expect(host.querySelector(".fragments-toast")?.textContent).toContain(
      "“Alpha” is taken, so this note is titled “Alpha (1)”.",
    );
    await act(async () => root.unmount());
  });

  it("stays quiet when the title is free there", async () => {
    const { files, host, root, moveTo } = await mount();

    await moveTo("Free");

    expect(files.has("Fragments/Free/Alpha.md")).toBe(true);
    expect(titleInput(host)?.value).toBe("Alpha");
    expect(host.querySelector(".fragments-toast")).toBeNull();
    await act(async () => root.unmount());
  });
});
