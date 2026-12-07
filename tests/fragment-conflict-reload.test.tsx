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

const header = `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\n`;
const other = `---\ntitle: Other\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nOther body\n`;

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

const mount = async () => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  vault.addFile("Fragments/Note.md", `${header}old body\n`, 2_000);
  vault.addFile("Fragments/Other.md", other, 1_000);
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
  });
  await wait(20);
  const editor = (): HTMLTextAreaElement | null =>
    viewEl.querySelector<HTMLTextAreaElement>(".fragments-editor");
  const type = async (value: string): Promise<void> => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(editor(), value);
      editor()?.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const banner = (): HTMLElement | null => viewEl.querySelector(".fragments-conflict");
  const button = (label: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent === label,
    );
  const row = (title: string): HTMLButtonElement | undefined =>
    [...viewEl.querySelectorAll<HTMLButtonElement>(".fragments-result")].find((candidate) =>
      candidate.textContent?.includes(title),
    );
  const footer = (): string => viewEl.querySelector(".fragments-editor-footer")?.textContent ?? "";
  const disk = (): string | undefined => vault.files.get("Fragments/Note.md")?.text;
  const changeOnDisk = (body: string): void => {
    const entry = vault.files.get("Fragments/Note.md");
    if (!entry) return;
    entry.text = `${header}${body}`;
    // An external editor's write moves the file's mtime; the file stays the same.
    entry.file.stat = { ...entry.file.stat, mtime: entry.file.stat.mtime + 1_000 };
  };
  const notice = (): HTMLElement | null =>
    viewEl.querySelector('.fragments-toast:not([data-state="closing"])');
  return {
    root,
    viewEl,
    editor,
    type,
    banner,
    notice,
    button,
    row,
    footer,
    disk,
    changeOnDisk,
    library,
    vault,
  };
};

describe("an external-edit conflict on a fragment", () => {
  it("keeps the draft behind a banner until the file version is loaded", async () => {
    const ui = await mount();
    expect(ui.editor()?.value).toBe("old body\n");

    await ui.type("my draft");
    ui.changeOnDisk("external body\n");
    await wait(900);

    // The file is protected, the draft stays visible and the way out is offered.
    expect(ui.disk()).toBe(`${header}external body\n`);
    expect(ui.editor()?.value).toBe("my draft");
    expect(ui.banner()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(ui.banner()?.textContent).toContain("changed outside Fragments");
    expect(ui.footer()).toContain("Changed on disk");

    // No retry loop while the user decides.
    await wait(1_500);
    expect(ui.disk()).toBe(`${header}external body\n`);
    expect(ui.banner()).not.toBeNull();
    // Only the message is live, so the copy button's "Copied" is not re-read.
    expect(ui.banner()?.getAttribute("role")).toBeNull();
    expect(ui.banner()?.querySelector('[role="alert"]')?.textContent).toBe(
      "This note changed outside Fragments.",
    );

    await act(async () => {
      ui.button("Load file version")?.focus();
      ui.button("Load file version")?.click();
    });
    await wait(20);
    expect(ui.editor()?.value).toBe("external body\n");
    expect(ui.banner()).toBeNull();
    expect(ui.footer()).not.toContain("Changed on disk");
    // The button left with the banner; the fragment's text holds focus.
    expect(document.activeElement).toBe(ui.editor());

    // Saving works again against the adopted file.
    await ui.type("external body\nand more\n");
    await wait(900);
    expect(ui.disk()).toBe(`${header}external body\nand more\n`);
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  it("keeps the draft and the banner when the user leaves and returns without choosing", async () => {
    const ui = await mount();
    await ui.type("my draft");
    ui.changeOnDisk("external body\n");
    await wait(900);
    expect(ui.banner()).not.toBeNull();

    await act(async () => {
      ui.row("Other")?.click();
    });
    await wait(40);
    expect(ui.editor()?.value).toBe("Other body\n");
    expect(ui.banner()).toBeNull();

    await act(async () => {
      ui.row("Note")?.click();
    });
    await wait(40);
    expect(ui.editor()?.value).toBe("my draft");
    expect(ui.banner()).not.toBeNull();
    await wait(1_000);
    expect(ui.disk()).toBe(`${header}external body\n`);

    await act(async () => {
      ui.button("Load file version")?.click();
    });
    await wait(20);
    expect(ui.editor()?.value).toBe("external body\n");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  it("keeps the draft and the banner when the file changes again while the user is away", async () => {
    const ui = await mount();
    await ui.type("my draft");
    ui.changeOnDisk("external A\n");
    await wait(900);
    expect(ui.banner()).not.toBeNull();
    await ui.type("my draft more");

    await act(async () => {
      ui.row("Other")?.click();
    });
    await wait(40);
    ui.changeOnDisk("external B while away\n");
    const entry = ui.vault.files.get("Fragments/Note.md");
    if (entry) await act(async () => ui.library.refresh(entry.file));
    await wait(40);

    await act(async () => {
      ui.row("Note")?.click();
    });
    await wait(40);
    expect(ui.editor()?.value).toBe("my draft more");
    expect(ui.banner()).not.toBeNull();
    // The fenced save control does not offer a write.
    expect(ui.button("Save")).toBeUndefined();
    expect(ui.footer()).toContain("not saved");
    await wait(1_000);
    expect(ui.disk()).toBe(`${header}external B while away\n`);
    await act(async () => ui.root.unmount());
  });

  it("keeps a conflicted draft when its file is deleted and re-created while away", async () => {
    const ui = await mount();
    await ui.type("my draft");
    ui.changeOnDisk("external A\n");
    await wait(900);
    expect(ui.banner()).not.toBeNull();

    await act(async () => {
      ui.row("Other")?.click();
    });
    await wait(40);
    await act(async () => {
      ui.vault.files.delete("Fragments/Note.md");
      ui.library.remove("Fragments/Note.md");
      const replacement = ui.vault.addFile("Fragments/Note.md", `${header}re-created\n`);
      await ui.library.refresh(replacement);
    });
    await wait(40);

    await act(async () => {
      ui.row("Note")?.click();
    });
    await wait(40);
    expect(ui.editor()?.value).toBe("my draft");
    expect(ui.banner()).not.toBeNull();
    expect(ui.footer()).toContain("not saved");
    await wait(1_000);
    expect(ui.disk()).toBe(`${header}re-created\n`);
    await act(async () => {
      ui.button("Load file version")?.click();
    });
    await wait(20);
    expect(ui.editor()?.value).toBe("re-created\n");
    expect(ui.banner()).toBeNull();
    await act(async () => ui.root.unmount());
  });

  it("keeps a failed draft when the file is edited while the user is away", async () => {
    const ui = await mount();
    const process = ui.vault.vault.process;
    ui.vault.vault.process = async () => {
      throw new Error("EACCES: permission denied");
    };
    await ui.type("unsaved draft");
    await act(async () => {
      ui.row("Other")?.click();
    });
    await wait(40);
    // The failure reads as a plain reason, not the system code.
    expect(ui.notice()?.textContent).toContain("isn’t allowed to change this file");
    expect(ui.notice()?.textContent).not.toContain("EACCES");
    ui.vault.vault.process = process;
    ui.changeOnDisk("edited while away\n");
    const entry = ui.vault.files.get("Fragments/Note.md");
    if (entry) await act(async () => ui.library.refresh(entry.file));
    await wait(40);

    await act(async () => {
      ui.row("Note")?.click();
    });
    await wait(40);
    // The draft comes back; its next save finds the edited file and stops at
    // the conflict instead of overwriting it or adopting it silently.
    expect(ui.editor()?.value).toBe("unsaved draft");
    await wait(1_000);
    expect(ui.banner()).not.toBeNull();
    // The banner supersedes the earlier permission error, which no longer applies.
    expect(ui.notice()).toBeNull();
    expect(ui.disk()).toBe(`${header}edited while away\n`);
    await act(async () => ui.root.unmount());
  });

  it("refuses rename and trash behind the banner without repeating its message", async () => {
    const ui = await mount();
    await ui.type("my draft");
    ui.changeOnDisk("external body\n");
    await wait(900);
    expect(ui.banner()).not.toBeNull();
    const confirm = window.confirm;
    window.confirm = () => true;

    await act(async () => {
      ui.viewEl.querySelector<HTMLButtonElement>('button[aria-label="Move to trash"]')?.click();
    });
    await wait(40);
    const title = ui.viewEl.querySelector<HTMLInputElement>(".fragments-title-input");
    await act(async () => {
      title?.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        title,
        "Renamed",
      );
      title?.dispatchEvent(new Event("input", { bubbles: true }));
      title?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait(40);
    window.confirm = confirm;

    // Each action was refused: the file stays where it was, with its text.
    expect(ui.disk()).toBe(`${header}external body\n`);
    expect(ui.vault.files.has("Fragments/Renamed.md")).toBe(false);
    // The banner already says why; no second copy of it appears as an alert.
    expect(ui.banner()?.textContent).toContain("changed outside Fragments");
    expect(ui.notice()).toBeNull();
    await act(async () => ui.root.unmount());
  });
});
