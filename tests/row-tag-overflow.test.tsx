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

const note = (title: string, tags: string[]): string =>
  `---\ntitle: ${title}\ntags: [${tags.join(", ")}]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

async function mount(files: Array<[string, string]>) {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, addFile } = createTestVault();
  for (const [path, text] of files) addFile(path, text, 1_000);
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
  return { viewEl, root };
}

const rowFor = (viewEl: HTMLElement, title: string): HTMLElement =>
  [...viewEl.querySelectorAll<HTMLElement>(".fragments-result")].find(
    (row) => row.querySelector(".fragments-result-name")?.textContent === title,
  ) as HTMLElement;

describe("tags on a list row", () => {
  it("shows two tags and counts the rest", async () => {
    const { viewEl, root } = await mount([
      ["Fragments/Many.md", note("Many", ["a", "b", "c", "d", "e"])],
    ]);
    const row = rowFor(viewEl, "Many");
    const pills = [...row.querySelectorAll(".fragments-result-meta small")];
    expect(pills.map((pill) => pill.textContent)).toEqual(["#a", "#b", "+33 more tags"]);
    const more = row.querySelector<HTMLElement>(".fragments-result-more");
    expect(more?.title).toBe("#c #d #e");
    expect(more?.querySelector("[aria-hidden='true']")?.textContent).toBe("+3");
    expect(more?.querySelector(".fragments-sr-only")?.textContent).toBe("3 more tags");
    await act(async () => root.unmount());
  });

  it("names a single hidden tag in the singular", async () => {
    const { viewEl, root } = await mount([["Fragments/Three.md", note("Three", ["a", "b", "c"])]]);
    const more = rowFor(viewEl, "Three").querySelector<HTMLElement>(".fragments-result-more");
    expect(more?.querySelector(".fragments-sr-only")?.textContent).toBe("1 more tag");
    await act(async () => root.unmount());
  });

  it("lets only the longer tag shrink", async () => {
    const { viewEl, root } = await mount([
      ["Fragments/Mixed.md", note("Mixed", ["a-really-long-tag-name", "go"])],
    ]);
    const pills = [...rowFor(viewEl, "Mixed").querySelectorAll<HTMLElement>("small")];
    expect(pills.map((pill) => pill.style.flexShrink)).toEqual(["1", "0"]);
    await act(async () => root.unmount());
  });

  it("adds no count when every tag is shown", async () => {
    const { viewEl, root } = await mount([["Fragments/Two.md", note("Two", ["a", "b"])]]);
    expect(rowFor(viewEl, "Two").querySelector(".fragments-result-more")).toBeNull();
    await act(async () => root.unmount());
  });

  it("puts the full title on the name for when it is cut short", async () => {
    const title = "A title long enough to be cut short in a narrow list pane";
    const { viewEl, root } = await mount([["Fragments/Long.md", note(title, [])]]);
    expect(rowFor(viewEl, title).querySelector<HTMLElement>(".fragments-result-name")?.title).toBe(
      title,
    );
    await act(async () => root.unmount());
  });
});
