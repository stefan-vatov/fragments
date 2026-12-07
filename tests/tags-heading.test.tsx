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

const note = `---\ntitle: Note\ntags: [work]\nstarred: false\nlanguage: "plaintext"\n---\n\nBody.\n`;

const tagged = (title: string, tags: string[]) =>
  `---\ntitle: ${title}\ntags: [${tags.join(", ")}]\n---\n\nBody.\n`;

const mount = async (files: [string, string][] = [["Fragments/Note.md", note]]) => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  document.body.replaceChildren();
  const vault = createTestVault();
  for (const [path, text] of files) vault.addFile(path, text, 1_000);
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
  return { root, viewEl };
};

describe("sidebar section headings", () => {
  it("does not show a collapse chevron on the Tags heading", async () => {
    const { root, viewEl } = await mount();
    const headings = [...viewEl.querySelectorAll<HTMLElement>(".fragments-section-heading")];
    const tagsHeading = headings.find((heading) => heading.textContent?.includes("Tags"));

    expect(tagsHeading).not.toBeUndefined();
    // Nothing in the Tags section collapses, so a chevron would promise an
    // interaction that does not exist.
    expect(tagsHeading?.querySelector("svg")).toBeNull();
    expect(tagsHeading?.querySelector("button")).toBeNull();
    await act(async () => root.unmount());
  });

  it("lists every tag behind a show-more row, ties in name order", async () => {
    // 23 tags used once each, plus "zeta" used twice so it ranks first.
    const names = Array.from({ length: 23 }, (_, index) => `tag${index + 1}`);
    const files: [string, string][] = names.map((name) => [
      `Fragments/${name}.md`,
      tagged(name, [name]),
    ]);
    files.push(
      ["Fragments/z1.md", tagged("z1", ["zeta"])],
      ["Fragments/z2.md", tagged("z2", ["zeta"])],
    );
    const { root, viewEl } = await mount(files);
    const tagRows = (): string[] =>
      [...viewEl.querySelectorAll(".fragments-navigation > button")]
        .map((button) => button.textContent ?? "")
        .filter((text) => text.startsWith("#") || text.startsWith("Show"));
    expect(tagRows()).toEqual([
      "#zeta2",
      ...names.slice(0, 19).map((name) => `#${name}1`),
      "Show 4 more",
    ]);
    const more = viewEl.querySelector<HTMLButtonElement>(".fragments-more");
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => more?.click());
    expect(tagRows()).toHaveLength(25);
    expect(tagRows().at(-2)).toBe("#tag231");
    expect(tagRows().at(-1)).toBe("Show fewer");
    expect(more?.getAttribute("aria-expanded")).toBe("true");
    await act(async () => more?.click());
    expect(tagRows()).toHaveLength(21);
    await act(async () => root.unmount());
  });
});
