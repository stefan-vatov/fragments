import { act } from "react";
import { createRoot } from "react-dom/client";
import type { TFile } from "obsidian";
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

const note = (index: number) =>
  `---\ntitle: Note ${index}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nBody ${index}.\n`;

const type = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  for (let index = 1; index <= 30; index++) {
    vault.addFile(`Fragments/Note ${index}.md`, note(index), 1_000 + index);
  }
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
  const viewport = viewEl.querySelector<HTMLElement>(".fragments-results") as HTMLElement;
  const scroll = async (top: number): Promise<void> => {
    await act(async () => {
      viewport.scrollTop = top;
      viewport.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  };
  const row = (title: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")].find(
      (candidate) => candidate.querySelector(".fragments-result-name")?.textContent === title,
    );
  const search = viewEl.querySelector<HTMLInputElement>("input.fragments-search-input");
  const typeQuery = async (value: string): Promise<void> => {
    await act(async () => {
      type(search as HTMLInputElement, value);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  return { ...vault, library, root, viewport, scroll, row, typeQuery };
};

// Rows are 88 px tall; the stubbed viewport is 600 px tall.
const ROW = 88;
const VIEW = 600;
const inView = (viewport: HTMLElement, index: number): boolean =>
  (index + 1) * ROW > viewport.scrollTop && index * ROW < viewport.scrollTop + VIEW;

describe("the fragment list", () => {
  it("returns to the top when the filter drops the open fragment", async () => {
    const { root, viewport, scroll, typeQuery } = await mount();
    await scroll(400);
    expect(viewport.scrollTop).toBe(400);
    // "Note 30" is open and does not match "note 1".
    await typeQuery("note 1");
    expect(viewport.scrollTop).toBe(0);
    await act(async () => root.unmount());
  });

  it("centres the open fragment when a search is cleared", async () => {
    const { root, viewport, scroll, row, typeQuery } = await mount();
    await typeQuery("note 12");
    await act(async () => row("Note 12")?.click());
    await typeQuery("");
    // Recent order: Note 12 is the 19th row (index 18).
    const index = 18;
    expect(row("Note 12")?.getAttribute("aria-posinset")).toBe(String(index + 1));
    expect(viewport.scrollTop).toBe(Math.round(index * ROW - (VIEW - ROW) / 2));
    expect(inView(viewport, index)).toBe(true);
    await scroll(0);
    await act(async () => root.unmount());
  });

  it("keeps the open row in view when a save moves it to the top", async () => {
    const { root, viewport, scroll, row, files, library } = await mount();
    // Note 10 sits at index 20 in Recent order; scroll it into view and open it.
    await scroll(1500);
    await act(async () => row("Note 10")?.click());
    expect(inView(viewport, 20)).toBe(true);
    const entry = files.get("Fragments/Note 10.md");
    expect(entry).toBeDefined();
    await act(async () => {
      if (!entry) return;
      entry.file.stat.mtime = 9_000;
      await library.refresh(entry.file);
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(row("Note 10")?.getAttribute("aria-posinset")).toBe("1");
    expect(inView(viewport, 0)).toBe(true);
    await act(async () => root.unmount());
  });

  it("glides the rows a save reorders when the list stays put", async () => {
    const { root, viewport, scroll, row, files, library } = await mount();
    // At the top of Recent order, Note 25 is the sixth row.
    await act(async () => row("Note 25")?.click());
    const animate = vi.spyOn(Element.prototype, "animate");
    const entry = files.get("Fragments/Note 25.md");
    await act(async () => {
      if (!entry) return;
      entry.file.stat.mtime = 9_000;
      await library.refresh(entry.file);
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(viewport.scrollTop).toBe(0);
    const glides = new Map(
      animate.mock.contexts.map((element, call) => [
        (element as HTMLElement).querySelector(".fragments-result-name")?.textContent,
        (animate.mock.calls[call]?.[0] as Keyframe[])[0]?.transform,
      ]),
    );
    // The saved row rises five rows; the five above it each step down one.
    expect(glides).toEqual(
      new Map([
        ["Note 25", "translateY(440px)"],
        ["Note 30", "translateY(-88px)"],
        ["Note 29", "translateY(-88px)"],
        ["Note 28", "translateY(-88px)"],
        ["Note 27", "translateY(-88px)"],
        ["Note 26", "translateY(-88px)"],
      ]),
    );
    // Selection, filtering and scrolling never glide.
    animate.mockClear();
    await act(async () => row("Note 30")?.click());
    await act(async () => {
      row("Note 30")?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await scroll(300);
    expect(animate).not.toHaveBeenCalled();
    animate.mockRestore();
    await act(async () => root.unmount());
  });

  it("does not glide when the list scrolls to keep the saved row in place", async () => {
    const { root, scroll, row, files, library } = await mount();
    await scroll(1500);
    await act(async () => row("Note 10")?.click());
    const animate = vi.spyOn(Element.prototype, "animate");
    const entry = files.get("Fragments/Note 10.md");
    await act(async () => {
      if (!entry) return;
      entry.file.stat.mtime = 9_000;
      await library.refresh(entry.file);
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(animate).not.toHaveBeenCalled();
    animate.mockRestore();
    await act(async () => root.unmount());
  });

  it("keeps the open row in view when a rename moves it to the top", async () => {
    const { root, viewport, scroll, row, app } = await mount();
    // Obsidian's frontmatter write updates the file's mtime, which moves the
    // renamed note to the top of Recent order.
    const fileManager = app.fileManager as unknown as {
      processFrontMatter: (file: TFile, fn: (data: unknown) => void) => Promise<void>;
    };
    const write = fileManager.processFrontMatter;
    fileManager.processFrontMatter = async (file, fn) => {
      await write(file, fn);
      file.stat.mtime = 9_000;
    };
    await scroll(1500);
    await act(async () => row("Note 10")?.click());
    expect(inView(viewport, 20)).toBe(true);
    const title = document.querySelector<HTMLInputElement>(".fragments-title-input");
    await act(async () => {
      title?.focus();
      type(title as HTMLInputElement, "Zz renamed");
      title?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const renamed = row("Zz renamed");
    expect(renamed?.getAttribute("aria-posinset")).toBe("1");
    expect(inView(viewport, 0)).toBe(true);
    await act(async () => root.unmount());
  });

  it("renders a viewport of rows above and below the visible window", async () => {
    const { root, viewport, scroll } = await mount();
    // Index 15 is the first visible row; 600 px holds seven rows.
    await scroll(15 * ROW);
    // The open row (index 0) is always rendered; leave it out.
    const positions = [...viewport.querySelectorAll(".fragments-result:not(.is-selected)")].map(
      (node) => Number(node.getAttribute("aria-posinset")),
    );
    expect(Math.min(...positions)).toBe(15 - 7 + 1);
    expect(Math.max(...positions)).toBe(22 + 7);
    await act(async () => root.unmount());
  });
});
