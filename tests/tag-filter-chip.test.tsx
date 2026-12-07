import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { AppShell } from "../src/app";
import { FragmentLibrary } from "../src/library";
import type FragmentsPlugin from "../src/main";
import type { FragmentsView } from "../src/view";
import { createTestVault } from "./vault";
import { accessibleName } from "./accessible-name";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const note = (title: string, tags: string) =>
  `---\ntitle: ${title}\ntags: [${tags}]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

describe("tag filter chips", () => {
  it("keeps the selected tag chip visible after it falls out of the top five", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();

    const { app, vault, addFile } = createTestVault();
    // "alpha" is in the short initial list, so it is one of the five chips.
    addFile("Fragments/Alpha.md", note("Alpha", "alpha"), 1_000);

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
    });

    const chip = (text: string): HTMLButtonElement | undefined =>
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-filter-row button")].find(
        (button) => button.textContent?.startsWith(text) ?? false,
      );

    await act(async () => {
      chip("#alpha")?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(chip("#alpha")?.className).toBe("active");

    // New content gives five other tags a higher count, pushing "alpha" out of
    // the top five while the filter is still applied.
    for (const tag of ["b1", "b2", "b3", "b4", "b5"]) {
      addFile(`Fragments/${tag}-one.md`, note(`${tag} one`, tag), 2_000);
      addFile(`Fragments/${tag}-two.md`, note(`${tag} two`, tag), 2_000);
    }
    await act(async () => {
      await library.load();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    // The filter is still applied, so its chip must remain reachable.
    expect(chip("#alpha")?.className).toBe("active");

    // Chips are toggles in one toolbar: the pressed chip is its tab stop, the
    // arrows move between chips, and pressing the active chip clears it.
    const toolbar = viewEl.querySelector(".fragments-filter-row");
    expect(toolbar?.getAttribute("role")).toBe("toolbar");
    expect(accessibleName(toolbar)).toBe("Filter by tag");
    expect(chip("#alpha")?.getAttribute("aria-pressed")).toBe("true");
    expect(chip("All")?.getAttribute("aria-pressed")).toBe("false");
    const stops = [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-filter-row button")]
      .filter((button) => button.tabIndex === 0)
      .map((button) => button.textContent);
    expect(stops).toEqual([chip("#alpha")?.textContent]);
    await act(async () => {
      chip("All")?.focus();
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement?.textContent).toMatch(/^#b/);
    await act(async () => {
      chip("#alpha")?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(chip("All")?.getAttribute("aria-pressed")).toBe("true");
    expect(chip("All")?.className).toBe("active");
    await act(async () => root.unmount());
  });

  it("counts chips within the current scope and hides them when the scope has no tags", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Python/Pandas.md", note("Pandas", "python, data"), 1_000);
    addFile("Fragments/Python/Plain.md", note("Plain", ""), 1_000);
    for (let index = 0; index < 4; index++)
      addFile(`Fragments/Bulk/Bulk ${index}.md`, note(`Bulk ${index}`, "bulk"), 1_000);
    await app.vault.createFolder("Fragments/Empty");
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
    });
    const chips = (): string[] =>
      [...viewEl.querySelectorAll(".fragments-filter-row button")].map(
        (button) => button.textContent ?? "",
      );
    const scope = async (name: string): Promise<void> => {
      await act(async () => {
        [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-navigation button")]
          .find((button) => button.textContent?.startsWith(name))
          ?.click();
      });
    };
    expect(chips()).toEqual(["All", "#bulk4", "#data1", "#python1"]);
    await scope("Python");
    expect(chips()).toEqual(["All", "#data1", "#python1"]);
    await scope("Empty");
    expect(viewEl.querySelector(".fragments-filter-row")).toBeNull();
    await act(async () => root.unmount());
  });

  it("scrolls the chip row with a vertical wheel and marks the overflowing edges", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/One.md", note("One", "alpha, beta, gamma, delta, epsilon"), 1_000);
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
    });
    const row = viewEl.querySelector<HTMLElement>(".fragments-filter-row") as HTMLElement;
    Object.defineProperty(row, "scrollWidth", { configurable: true, value: 437 });
    Object.defineProperty(row, "clientWidth", { configurable: true, value: 311 });
    row.dispatchEvent(new Event("scroll"));
    expect(row.hasAttribute("data-overflow-start")).toBe(false);
    expect(row.hasAttribute("data-overflow-end")).toBe(true);

    const wheel = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    row.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(row.scrollLeft).toBe(60);
    row.dispatchEvent(new Event("scroll"));
    expect(row.hasAttribute("data-overflow-start")).toBe(true);
    expect(row.hasAttribute("data-overflow-end")).toBe(true);

    // A sideways gesture keeps its native behaviour.
    const sideways = new WheelEvent("wheel", { deltaX: 40, deltaY: 5, cancelable: true });
    row.dispatchEvent(sideways);
    expect(sideways.defaultPrevented).toBe(false);
    await act(async () => root.unmount());
  });
  it("recomputes the edge fade when the scope changes the chips but not the row width", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const { app, addFile } = createTestVault();
    addFile("Fragments/Wide/One.md", note("One", "alpha, beta, gamma, delta, epsilon"), 1_000);
    addFile("Fragments/Narrow/Two.md", note("Two", "zeta"), 1_000);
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
    });
    const row = viewEl.querySelector<HTMLElement>(".fragments-filter-row") as HTMLElement;
    // Each chip is 100 px wide in a 311 px row; no resize or scroll follows a
    // scope change, so only the new chips can tell the row to update.
    Object.defineProperty(row, "scrollWidth", {
      configurable: true,
      get: () => row.querySelectorAll("button").length * 100,
    });
    Object.defineProperty(row, "clientWidth", { configurable: true, value: 311 });
    row.dispatchEvent(new Event("scroll"));
    expect(row.hasAttribute("data-overflow-end")).toBe(true);
    const scope = async (name: string): Promise<void> => {
      await act(async () => {
        [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-navigation button")]
          .find((button) => button.textContent?.startsWith(name))
          ?.click();
      });
    };
    await scope("Narrow");
    expect(viewEl.querySelector(".fragments-filter-row")).toBe(row);
    expect(row.hasAttribute("data-overflow-end")).toBe(false);
    await scope("Wide");
    expect(row.hasAttribute("data-overflow-end")).toBe(true);
    await act(async () => root.unmount());
  });
});
