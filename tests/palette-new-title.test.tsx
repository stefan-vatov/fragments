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

const tick = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const note = (title: string): string =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${title} body.\n`;

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const { app, files, addFile } = createTestVault();
  addFile("Fragments/Notes/Deploy script.md", note("Deploy script"), 1_000);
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
    await tick();
  });
  await act(async () => {
    viewEl.querySelector<HTMLButtonElement>('button[aria-label^="Command palette"]')?.click();
    await tick(10);
  });
  const input = viewEl.querySelector<HTMLInputElement>("input.fragments-palette-input")!;
  const type = async (value: string): Promise<void> => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const command = (): HTMLElement | null =>
    viewEl.querySelector<HTMLElement>("#fragments-palette-commands + [role=option]");
  const active = (): string | null | undefined =>
    viewEl.querySelector(".fragments-palette [role=option][aria-selected=true]")?.textContent;
  return { root, viewEl, files, input, type, command, active };
};

describe("palette create command", () => {
  it("names a query that matches no title and Enter creates that snippet", async () => {
    const { root, viewEl, files, input, type, command, active } = await mount();
    await type("Brand new idea");
    expect(command()?.textContent).toBe("New snippet “Brand new idea”");
    // No snippet matches, so Enter picks the command.
    expect(active()).toBe("New snippet “Brand new idea”");

    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await tick(40);
    });

    expect(viewEl.querySelector(".fragments-palette")).toBeNull();
    expect(files.get("Fragments/Brand new idea.md")?.text).toContain('title: "Brand new idea"');
    expect(viewEl.querySelector<HTMLInputElement>("input.fragments-title-input")?.value).toBe(
      "Brand new idea",
    );
    // The title is already set, so the text takes focus.
    expect(document.activeElement).toBe(viewEl.querySelector("textarea.fragments-editor"));
    await act(async () => root.unmount());
  });

  it("keeps the plain command for an existing title or the command's own name", async () => {
    const { root, type, command } = await mount();
    await type("deploy script");
    expect(command()?.textContent).toBe("New snippet");
    await type("new sni");
    expect(command()?.textContent).toBe("New snippet");
    await type("");
    expect(command()?.textContent).toBe("New snippet");
    await act(async () => root.unmount());
  });
});
