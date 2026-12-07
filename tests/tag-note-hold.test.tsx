import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const note = `---\ntitle: "A"\ntags: [work, keep]\nstarred: false\nlanguage: "plaintext"\n---\n\nA body.\n`;

// Opens A, replaces its tags with "keep, two words" and commits with Enter, so
// the note reads "Removed #work · saved as #two-words".
const commitTags = async () => {
  const { app, addFile } = createTestVault();
  addFile("Fragments/A.md", note, 3_000);
  const library = new FragmentLibrary(app, { folder: "Fragments" });
  await library.load();
  const plugin = {
    app,
    library,
    settings: { folder: "Fragments", snippetFont: "monospace", customSnippetFont: "" },
    subscribeSettings: () => () => undefined,
    settingsSnapshot: () => 0,
  } as unknown as FragmentsPlugin;
  const host = document.createElement("div");
  document.body.append(host);
  const view = { containerEl: host, contentEl: host } as unknown as FragmentsView;
  const root = createRoot(host);
  await act(async () => {
    root.render(<AppShell plugin={plugin} view={view} handle={() => undefined} />);
  });
  const addTag = (): HTMLButtonElement | undefined =>
    [...host.querySelectorAll<HTMLButtonElement>(".fragments-tags button")].find(
      (button) => button.textContent === "+ tag",
    );
  await act(async () => addTag()?.click());
  const input = host.querySelector<HTMLInputElement>("input.fragments-tag-input");
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setValue?.call(input, "keep, two words");
    input?.dispatchEvent(new Event("input", { bubbles: true }));
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  // From here the note's timer runs on fake time.
  vi.useFakeTimers();
  const shown = (): string => host.querySelector(".fragments-tag-note")?.textContent ?? "missing";
  const wait = async (ms: number): Promise<void> => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  const fire = async (target: Element | null | undefined, type: string): Promise<void> => {
    await act(async () => {
      target?.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: null }));
    });
  };
  return { host, root, shown, wait, fire, addTag };
};

describe("the tag note", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    document.body.replaceChildren();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sits on a line of its own outside the chip row", async () => {
    const ui = await commitTags();
    const output = ui.host.querySelector(".fragments-tag-note");
    expect(output?.tagName).toBe("OUTPUT");
    expect(output?.closest(".fragments-tags")).toBeNull();
    expect(output?.parentElement?.classList.contains("fragments-properties")).toBe(true);
    await act(async () => ui.root.unmount());
  });

  it("stays for four seconds once focus leaves the tags", async () => {
    const ui = await commitTags();
    expect(ui.shown()).toBe("Removed #work · saved as #two-words");
    // Enter hands focus to "+ tag", which holds the note.
    expect(document.activeElement).toBe(ui.addTag());
    await ui.wait(10_000);
    expect(ui.shown()).toBe("Removed #work · saved as #two-words");

    await act(async () => ui.addTag()?.blur());
    await ui.wait(3_500);
    expect(ui.shown()).toBe("Removed #work · saved as #two-words");
    await ui.wait(600);
    expect(ui.shown()).toBe("");
    await act(async () => ui.root.unmount());
  });

  it("is held while the pointer rests on it", async () => {
    const ui = await commitTags();
    await act(async () => ui.addTag()?.blur());
    const output = ui.host.querySelector(".fragments-tag-note");
    await ui.wait(3_000);
    await ui.fire(output, "pointerover");
    await ui.wait(10_000);
    expect(ui.shown()).toBe("Removed #work · saved as #two-words");
    await ui.fire(output, "pointerout");
    await ui.wait(3_500);
    expect(ui.shown()).toBe("Removed #work · saved as #two-words");
    await ui.wait(600);
    expect(ui.shown()).toBe("");
    await act(async () => ui.root.unmount());
  });
});
