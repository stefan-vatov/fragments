import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it } from "vitest";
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

const note = (title: string, body: string) =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n${body}\n`;
const tick = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// A note whose draft could not be saved ("disk full") when the editor left it,
// so the draft is kept for the note while another one is open.
const mount = async (path = "Fragments/A.md", title = "Alpha") => {
  const vault = createTestVault();
  vault.addFile(path, note(title, "Old body"), 1_000);
  vault.addFile("Fragments/B.md", note("Beta", "Beta body"), 2_000);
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
  const row = (name: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")].find((button) =>
      button.textContent?.includes(name),
    );
  const editor = (): HTMLTextAreaElement | null =>
    viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
  const button = (label: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.trim() === label,
    );
  const open = async (name: string): Promise<void> => {
    await act(async () => {
      row(name)?.click();
      await tick(50);
    });
  };
  const type = async (text: string): Promise<void> => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(editor(), text);
      editor()?.dispatchEvent(new Event("input", { bubbles: true }));
      await tick();
    });
  };
  const click = async (label: string): Promise<void> => {
    await act(async () => {
      button(label)?.click();
      await tick(50);
    });
  };
  const remove = async (): Promise<void> => {
    await act(async () => {
      vault.files.delete(path);
      library.remove(path);
      await tick();
    });
  };
  const recreate = async (body: string): Promise<void> => {
    await act(async () => {
      const file = vault.addFile(path, note(title, body), Date.now());
      await library.refresh(file);
      await tick();
    });
  };
  const store = vault.vault as unknown as Record<string, unknown>;
  const process = store.process;
  const failSaves = (): void => {
    store.process = async () => {
      throw new Error("disk full");
    };
  };
  const healSaves = (): void => {
    store.process = process;
  };
  const retitle = async (value: string): Promise<void> => {
    const input = viewEl.querySelector<HTMLInputElement>("input.fragments-title-input");
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setValue?.call(input, value);
      input?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      await tick(50);
    });
  };
  const recovery = (): string | null | undefined =>
    viewEl.querySelector<HTMLTextAreaElement>(".fragments-recovered-text")?.value;
  const banner = (): Element | null => viewEl.querySelector(".fragments-conflict");
  return {
    root,
    viewEl,
    vault,
    open,
    type,
    click,
    remove,
    recreate,
    failSaves,
    healSaves,
    retitle,
    editor,
    recovery,
    banner,
  };
};

describe("a kept draft", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
  });

  it("does not return once a newer draft for the note was dismissed", async () => {
    const ui = await mount();
    await ui.open("Alpha");
    await ui.type("Old body D1");
    ui.failSaves();
    await ui.open("Beta");
    await ui.open("Alpha");
    expect(ui.editor()?.value).toBe("Old body D1");

    await ui.type("Old body D1 D2");
    await ui.remove();
    expect(ui.recovery()).toBe("Old body D1 D2");
    await ui.click("Dismiss");
    expect(ui.recovery()).toBeUndefined();

    await ui.recreate("Re-created body");
    await ui.open("Beta");
    await ui.open("Alpha");
    // The dismissed draft is gone, and so is the older one it replaced.
    expect(ui.editor()?.value).toBe("Re-created body\n");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });
  // Leaves Alpha with a draft that could not be saved, then deletes its file
  // while Beta is open.
  const deleteWhileAway = async () => {
    const ui = await mount();
    await ui.open("Alpha");
    ui.failSaves();
    await ui.type("Old body D1");
    await ui.open("Beta");
    await ui.remove();
    return ui;
  };

  it("is offered in the recovery block when its file is deleted while another note is open", async () => {
    const ui = await deleteWhileAway();
    expect(ui.editor()?.value).toBe("Beta body\n");
    expect(ui.recovery()).toBe("Old body D1");
    await act(async () => ui.root.unmount());
  });

  it("returns as a conflict when the file is re-created before it is dismissed", async () => {
    const ui = await deleteWhileAway();
    await ui.recreate("Re-created body");
    await ui.open("Alpha");
    expect(ui.editor()?.value).toBe("Old body D1");
    expect(ui.banner()).not.toBeNull();
    expect(ui.recovery()).toBeUndefined();
    await act(async () => ui.root.unmount());
  });

  it("stays gone once dismissed from the recovery block", async () => {
    const ui = await deleteWhileAway();
    await ui.click("Dismiss");
    expect(ui.recovery()).toBeUndefined();
    await ui.recreate("Re-created body");
    await ui.open("Alpha");
    expect(ui.editor()?.value).toBe("Re-created body\n");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  // Deletes Alpha's file while Alpha is open with an unsaved draft.
  const deleteWhileOpen = async () => {
    const ui = await mount();
    await ui.open("Alpha");
    await ui.type("Old body D1");
    await ui.remove();
    return ui;
  };

  it("is offered in the recovery block when its file is deleted while its note is open", async () => {
    const ui = await deleteWhileOpen();
    expect(ui.recovery()).toBe("Old body D1");
    await act(async () => ui.root.unmount());
  });

  it("deleted while open returns as a conflict when the file is re-created before it is dismissed", async () => {
    const ui = await deleteWhileOpen();
    await ui.recreate("Re-created body");
    await ui.open("Beta");
    await ui.open("Alpha");
    expect(ui.editor()?.value).toBe("Old body D1");
    expect(ui.banner()).not.toBeNull();
    expect(ui.recovery()).toBeUndefined();
    expect(ui.vault.files.get("Fragments/A.md")?.text).toContain("Re-created body");
    await act(async () => ui.root.unmount());
  });

  it("deleted while open stays gone once dismissed", async () => {
    const ui = await deleteWhileOpen();
    await ui.click("Dismiss");
    await ui.recreate("Re-created body");
    await ui.open("Beta");
    await ui.open("Alpha");
    expect(ui.editor()?.value).toBe("Re-created body\n");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  it("is not attached to a new snippet Fragments creates at the deleted note's path", async () => {
    const ui = await mount("Fragments/Untitled fragment.md", "Untitled fragment");
    await ui.open("Untitled fragment");
    ui.failSaves();
    await ui.type("Old body D1");
    await ui.open("Beta");
    await ui.remove();
    expect(ui.recovery()).toBe("Old body D1");

    await ui.click("New snippet");
    expect(ui.vault.files.has("Fragments/Untitled fragment.md")).toBe(true);
    expect(ui.editor()?.value).toBe("");
    expect(ui.banner()).toBeNull();
    expect(ui.recovery()).toBe("Old body D1");
    await act(async () => ui.root.unmount());
  });

  it("is not attached to a new snippet renamed to the deleted note's title", async () => {
    const ui = await mount("Fragments/Phantom.md", "Phantom");
    await ui.open("Phantom");
    ui.failSaves();
    await ui.type("Old body D1");
    await ui.open("Beta");
    await ui.remove();
    ui.healSaves();

    await ui.click("New snippet");
    await ui.retitle("Phantom");
    expect(ui.vault.files.has("Fragments/Phantom.md")).toBe(true);
    expect(ui.editor()?.value).toBe("");
    expect(ui.banner()).toBeNull();
    expect(ui.recovery()).toBe("Old body D1");
    await ui.open("Beta");
    await ui.open("Phantom");
    expect(ui.editor()?.value).toBe("");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });
});
