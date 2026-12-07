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

const note = (title: string) =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${title} body\n`;

const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("keyboard navigation in the list", () => {
  it("moves the selection with the arrow, Home and End keys", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Alpha.md", note("Alpha"), 3_000);
    addFile("Fragments/Beta.md", note("Beta"), 2_000);
    addFile("Fragments/Gamma.md", note("Gamma"), 1_000);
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

    const rows = (): HTMLButtonElement[] => [
      ...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result"),
    ];
    const press = async (key: string): Promise<void> => {
      await act(async () => {
        (document.activeElement as HTMLElement | null)?.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
        await tick(40);
      });
    };

    await act(async () => {
      rows()[0]?.focus();
      rows()[0]?.click();
      await tick(20);
    });
    expect(rows()[0]?.getAttribute("aria-selected")).toBe("true");

    await press("ArrowDown");
    expect(rows()[1]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(rows()[1]);

    await press("End");
    expect(rows()[2]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(rows()[2]);

    await press("Home");
    expect(rows()[0]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(rows()[0]);
    await act(async () => root.unmount());
  });
});

describe("the list's tab stop while it scrolls", () => {
  const mountMany = async (count: number) => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    for (let index = 0; index < count; index++) {
      const name = `Note ${String(index).padStart(2, "0")}`;
      addFile(`Fragments/${name}.md`, note(name), 100_000 - index);
    }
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
    const list = viewEl.querySelector<HTMLElement>(".fragments-results") as HTMLElement;
    const selectedRow = (): HTMLElement | null =>
      viewEl.querySelector<HTMLElement>(".fragments-result.is-selected");
    const press = async (key: string): Promise<void> => {
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
        await tick(40);
      });
    };
    const scrollTo = async (top: number): Promise<void> => {
      await act(async () => {
        list.scrollTop = top;
        list.dispatchEvent(new Event("scroll"));
        await tick(10);
      });
    };
    return { root, viewEl, list, selectedRow, press, scrollTo };
  };

  it("keeps the selected row rendered and focused when the list scrolls away", async () => {
    const { root, viewEl, selectedRow, scrollTo } = await mountMany(40);
    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>(".fragments-result")?.click();
      viewEl.querySelector<HTMLButtonElement>(".fragments-result")?.focus();
      await tick(10);
    });
    const focused = document.activeElement;
    expect(focused?.textContent).toContain("Note 00");
    await scrollTo(30 * 88);
    // Scrolled far past it, the row stays mounted with focus and the tab stop.
    expect(selectedRow()?.textContent).toContain("Note 00");
    expect(document.activeElement).toBe(focused);
    expect(selectedRow()?.tabIndex).toBe(0);
    expect(viewEl.querySelectorAll('.fragments-result[tabindex="0"]').length).toBe(1);
    await act(async () => root.unmount());
  });

  it("pages with page down and page up", async () => {
    const { root, viewEl, selectedRow, press } = await mountMany(40);
    await act(async () => {
      viewEl.querySelector<HTMLButtonElement>(".fragments-result")?.click();
      viewEl.querySelector<HTMLButtonElement>(".fragments-result")?.focus();
      await tick(10);
    });
    // jsdom has no layout: the list assumes a 600 px viewport, six rows a page.
    await press("PageDown");
    expect(selectedRow()?.textContent).toContain("Note 06");
    expect(document.activeElement).toBe(selectedRow());
    await press("PageUp");
    expect(selectedRow()?.textContent).toContain("Note 00");
    expect(document.activeElement).toBe(selectedRow());
    await act(async () => root.unmount());
  });

  it("continues from the latest row when keys repeat before focus moves", async () => {
    const { root, viewEl, selectedRow } = await mountMany(20);
    const first = viewEl.querySelector<HTMLButtonElement>(".fragments-result");
    await act(async () => {
      first?.click();
      first?.focus();
      await tick(10);
    });
    await act(async () => {
      // Three repeats land on the same row before the next frame moves focus.
      for (let index = 0; index < 3; index++)
        first?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
        );
      await tick(40);
    });
    expect(selectedRow()?.textContent).toContain("Note 03");
    expect(document.activeElement).toBe(selectedRow());
    await act(async () => root.unmount());
  });

  it("opens the row the arrows reached when Enter follows before focus moves", async () => {
    const { root, viewEl } = await mountMany(20);
    const first = viewEl.querySelector<HTMLButtonElement>(".fragments-result");
    await act(async () => {
      first?.click();
      first?.focus();
      await tick(10);
    });
    await act(async () => {
      for (const key of ["ArrowDown", "Enter"])
        first?.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      await tick(40);
    });
    expect(viewEl.querySelector<HTMLInputElement>(".fragments-title-wrap input")?.value).toBe(
      "Note 01",
    );
    // Enter moved on to the text; the arrow's pending focus must not pull
    // focus back to the row once its frame runs.
    expect(document.activeElement?.classList.contains("fragments-editor")).toBe(true);
    await act(async () => root.unmount());
  });

  it("names options by title and gives their place in the whole list", async () => {
    const { root, viewEl } = await mountMany(40);
    const rows = [...viewEl.querySelectorAll<HTMLElement>(".fragments-result")];
    // Only a window of the 40 rows is rendered.
    expect(rows.length).toBeLessThan(40);
    const row = rows[2] as HTMLElement;
    expect(row.getAttribute("aria-setsize")).toBe("40");
    expect(row.getAttribute("aria-posinset")).toBe("3");
    const text = (ids: string | null): string =>
      (ids ?? "")
        .split(" ")
        .map((id) => viewEl.ownerDocument.getElementById(id)?.textContent ?? "")
        .join(" ");
    expect(text(row.getAttribute("aria-labelledby"))).toBe("Note 02");
    // The age is the last part of the description (these notes date from 1970).
    expect(text(row.getAttribute("aria-describedby"))).toMatch(/1970$/);
    expect(row.hasAttribute("aria-current")).toBe(false);
    await act(async () => {
      row.click();
      await tick(10);
    });
    expect(row.getAttribute("aria-selected")).toBe("true");
    expect(row.hasAttribute("aria-current")).toBe(false);
    await act(async () => root.unmount());
  });

  it("forwards focus from the scroller to a row", async () => {
    const { root, viewEl, list } = await mountMany(10);
    expect(list.tabIndex).toBe(-1);
    await act(async () => {
      list.focus();
      await tick(10);
    });
    expect(document.activeElement?.classList.contains("fragments-result")).toBe(true);
    expect(viewEl.contains(document.activeElement)).toBe(true);
    await act(async () => root.unmount());
  });
});
