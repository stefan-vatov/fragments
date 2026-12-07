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
const tagged = `---\ntitle: Prune branches\ntags: [git, shell]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const type = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, addFile } = createTestVault();
  addFile("Fragments/Note.md", note, 1_000);
  addFile("Fragments/Prune branches.md", tagged, 2_000);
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
  const search = viewEl.querySelector<HTMLInputElement>("input.fragments-global-search-input")!;
  const query = async (value: string): Promise<void> => {
    await act(async () => {
      search.focus();
      type(search, value);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  return { viewEl, root, query };
};

describe("the global search field", () => {
  it("describes the fields it actually searches", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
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

    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-global-search-input");
    expect(search?.getAttribute("placeholder") ?? "").toMatch(/titles and tags/i);
    await act(async () => root.unmount());
  });

  it("marks a tag hit as well as a title hit", async () => {
    const { viewEl, root, query } = await mount();
    await query("git");
    const detail = viewEl.querySelector(".fragments-global-result-detail");
    expect(detail?.textContent).toBe("All snippets · #git #shell");
    expect(
      [...(detail?.querySelectorAll("mark.fragments-hit") ?? [])].map((m) => m.textContent),
    ).toEqual(["git"]);
    await act(async () => root.unmount());
  });

  it("names the query when nothing matches and points to the list", async () => {
    const { viewEl, root, query } = await mount();
    await query("zzqx");
    const empty = viewEl.querySelector(".fragments-global-no-results");
    expect(empty?.textContent).toBe(
      "No titles or tags match “zzqx”. Search body text from the list.",
    );
    expect(empty?.getAttribute("role")).toBe("status");
    await act(async () => root.unmount());
  });
});
