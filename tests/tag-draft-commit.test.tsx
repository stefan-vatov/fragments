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
const tick = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("tag edits across a selection change", () => {
  it("keeps typed tags open through an external rename and commits them to the renamed fragment", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    const file = vault.addFile("Fragments/Alpha.md", note("Alpha"), 1_000);
    vault.addFile("Fragments/Beta.md", note("Beta"), 2_000);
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
      await tick();
    });

    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")]
        .find((button) => button.textContent?.includes("Alpha"))
        ?.click();
      await tick();
    });
    const addTag = [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "+ tag",
    );
    await act(async () => {
      addTag?.click();
      await tick();
    });
    const tagInput = viewEl.querySelector<HTMLInputElement>("input.fragments-tag-input");
    expect(tagInput).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      tagInput?.focus();
      setter?.call(tagInput, "studio");
      tagInput?.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });

    // External rename while the tag editor still holds focus: no blur fires.
    await act(async () => {
      const entry = vault.files.get("Fragments/Alpha.md");
      if (!entry) throw new Error("missing file");
      const text = entry.text;
      vault.files.delete("Fragments/Alpha.md");
      // The plugin's rename handler evicts the old path, records the move and
      // re-indexes the file under its new path.
      library.remove("Fragments/Alpha.md");
      const renamed = vault.addFile("Fragments/Renamed.md", text, entry.file.stat.mtime);
      library.relocate("Fragments/Alpha.md", "Fragments/Renamed.md");
      await library.refresh(renamed);
      await tick(120);
    });

    // The same note moved: the field, its text and focus stay, and nothing is
    // committed until the user does.
    const kept = viewEl.querySelector<HTMLInputElement>("input.fragments-tag-input");
    expect(kept?.value).toBe("studio");
    expect(document.activeElement).toBe(kept);
    expect(vault.files.get("Fragments/Renamed.md")?.text ?? "").not.toContain("studio");
    await act(async () => {
      kept?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await tick(60);
    });
    expect(vault.files.get("Fragments/Renamed.md")?.text ?? "").toContain("studio");
    expect(vault.files.has("Fragments/Alpha.md")).toBe(false);
    expect(viewEl.querySelector("input.fragments-tag-input")).toBeNull();
    await act(async () => root.unmount());
  });

  it("returns focus to the add-tag button after Enter or Escape", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    vault.addFile("Fragments/Alpha.md", note("Alpha"), 1_000);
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
      await tick();
    });
    const addTag = (): HTMLButtonElement | undefined =>
      [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "+ tag",
      );
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    for (const [key, value] of [
      ["Enter", "studio"],
      ["Escape", "abandoned"],
    ] as const) {
      await act(async () => {
        addTag()?.click();
        await tick();
      });
      const tagInput = viewEl.querySelector<HTMLInputElement>("input.fragments-tag-input");
      expect(document.activeElement).toBe(tagInput);
      const press = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      await act(async () => {
        setter?.call(tagInput, value);
        tagInput?.dispatchEvent(new Event("input", { bubbles: true }));
        tagInput?.dispatchEvent(press);
        await tick(60);
      });
      // Enter's default would otherwise press the button focus just moved to.
      if (key === "Enter") expect(press.defaultPrevented).toBe(true);
      expect(viewEl.querySelector("input.fragments-tag-input")).toBeNull();
      expect(document.activeElement).toBe(addTag());
    }
    const written = vault.files.get("Fragments/Alpha.md")?.text ?? "";
    expect(written).toContain("studio");
    expect(written).not.toContain("abandoned");
    await act(async () => root.unmount());
  });

  it("adds a typed tag beside the existing ones instead of extending the last", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    vault.addFile(
      "Fragments/Beta.md",
      note("Beta").replace("tags: []", "tags: [bulk, even]"),
      1_000,
    );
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
      await tick();
    });
    await act(async () => {
      [...viewEl.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "+ tag")
        ?.click();
      await tick();
    });
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-tag-input");
    expect(input?.value).toBe("bulk, even, ");
    // Typing goes to the end of the field, after the separator.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(input, `${input?.value ?? ""}newtag`);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });
    await act(async () => {
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await tick(60);
    });
    const written = vault.files.get("Fragments/Beta.md")?.text ?? "";
    expect(written).toContain("tags: [bulk, even, newtag]");
    await act(async () => root.unmount());
  });

  it("leaves the file untouched when the tags are committed unchanged", async () => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
    const vault = createTestVault();
    const alpha = note("Alpha");
    const beta = note("Beta").replace("tags: []", "tags: [shell, git]");
    vault.addFile("Fragments/Alpha.md", alpha, 2_000);
    vault.addFile("Fragments/Beta.md", beta, 1_000);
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
      await tick();
    });
    const commitUnchanged = async (title: string): Promise<void> => {
      await act(async () => {
        [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")]
          .find((button) => button.textContent?.includes(title))
          ?.click();
        await tick();
      });
      await act(async () => {
        [...viewEl.querySelectorAll<HTMLButtonElement>("button")]
          .find((button) => button.textContent === "+ tag")
          ?.click();
        await tick();
      });
      const input = viewEl.querySelector<HTMLInputElement>("input.fragments-tag-input");
      expect(input).not.toBeNull();
      await act(async () => {
        input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        await tick(60);
      });
      expect(viewEl.querySelector("input.fragments-tag-input")).toBeNull();
    };

    // An empty draft on a note without tags, and an untouched draft on one with tags.
    await commitUnchanged("Alpha");
    expect(vault.files.get("Fragments/Alpha.md")?.text).toBe(alpha);
    await commitUnchanged("Beta");
    expect(vault.files.get("Fragments/Beta.md")?.text).toBe(beta);
    await act(async () => root.unmount());
  });
});
