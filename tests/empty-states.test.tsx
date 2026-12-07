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

const type = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const mount = async (withNote: boolean, folders: string[] = []) => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, addFile, vault } = createTestVault();
  if (withNote) addFile("Fragments/Python/Note.md", note, 1_000);
  for (const folder of folders) await vault.createFolder(folder);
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
  const button = (text: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.trim() === text,
    );
  const scope = async (name: string): Promise<void> => {
    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-navigation button")]
        .find((candidate) => candidate.textContent?.startsWith(name))
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  const current = (): string =>
    viewEl.querySelector(".fragments-navigation [aria-current='page'] span")?.textContent ?? "";
  return { root, viewEl, vault, button, scope, current };
};

describe("the empty list state", () => {
  it("echoes a query that matched nothing and clears only the search", async () => {
    const { root, viewEl, button, scope, current } = await mount(true);
    await scope("Python");
    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-search-input");
    await act(async () => {
      type(search as HTMLInputElement, "zzz");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const empty = viewEl.querySelector(".fragments-empty");
    expect(empty?.textContent ?? "").toContain("No snippets match “zzz”");
    await act(async () => {
      button("Clear search")?.focus();
      button("Clear search")?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The scope survives; only the query is gone.
    expect((search as HTMLInputElement).value).toBe("");
    // The button leaves with the empty state; focus goes back to the search.
    expect(document.activeElement).toBe(search);
    expect(current()).toBe("Python");
    expect(viewEl.querySelectorAll(".fragments-result").length).toBe(1);
    await act(async () => root.unmount());
  });

  it("offers to search every snippet from inside a scope", async () => {
    const { root, viewEl, button, scope, current } = await mount(true, ["Fragments/Go"]);
    await scope("Go");
    const search = viewEl.querySelector<HTMLInputElement>("input.fragments-search-input");
    await act(async () => {
      type(search as HTMLInputElement, "note");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await act(async () => {
      button("Search all snippets")?.focus();
      button("Search all snippets")?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(current()).toBe("All snippets");
    expect(document.activeElement).toBe(search);
    expect((search as HTMLInputElement).value).toBe("note");
    expect(viewEl.querySelectorAll(".fragments-result").length).toBe(1);
    // Inside All there is nowhere wider to search.
    await act(async () => {
      type(search as HTMLInputElement, "zzz");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(button("Clear search")).not.toBeUndefined();
    expect(button("Search all snippets")).toBeUndefined();
    await act(async () => root.unmount());
  });

  it("describes an empty collection and creates a snippet in it", async () => {
    const { root, viewEl, vault, button, scope } = await mount(true, ["Fragments/Go"]);
    await scope("Go");
    expect(viewEl.querySelector(".fragments-empty")?.textContent).toContain(
      "No snippets in Go yet.",
    );
    expect(viewEl.querySelector(".fragments-empty")?.textContent).not.toContain("No matches");
    await act(async () => {
      button("New snippet here")?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(vault.getAbstractFileByPath("Fragments/Go/Untitled fragment.md")).not.toBeNull();
    await act(async () => root.unmount());
  });

  it("describes an empty Starred scope without a misleading clear action", async () => {
    const { root, viewEl, button, scope } = await mount(true);
    await scope("Starred");
    expect(viewEl.querySelector(".fragments-empty")?.textContent).toBe(
      "Nothing starred yet. Star a snippet to pin it here.",
    );
    expect(button("Clear search")).toBeUndefined();
    await act(async () => root.unmount());
  });

  it("keeps the create state for a genuinely empty library", async () => {
    const { root, viewEl } = await mount(false);
    const empty = viewEl.querySelector(".fragments-empty");
    expect(empty?.textContent ?? "").toContain("No fragments yet");
    expect(empty?.textContent ?? "").not.toContain("No snippets match");
    await act(async () => root.unmount());
  });
});
