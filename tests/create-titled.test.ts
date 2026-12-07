import { describe, expect, it } from "vitest";
import { FragmentLibrary } from "../src/library";
import { createTestVault } from "./vault";

const note = (title: string): string =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nbody\n`;

describe("creating a titled fragment", () => {
  it("writes the title and finds a free file name for it", async () => {
    const { app, files, addFile } = createTestVault();
    // A file named Notes whose title is something else.
    addFile("Fragments/Notes.md", note("Old notes"), 1_000);
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();

    expect(await library.create("", " Notes.md ")).toBe("Fragments/Notes (1).md");
    expect(files.get("Fragments/Notes (1).md")?.text).toContain('title: "Notes"');
    expect(await library.create("Shell", "a/b: c")).toBe("Fragments/Shell/a-b- c.md");
    expect(files.get("Fragments/Shell/a-b- c.md")?.text).toContain('title: "a/b: c"');
  });

  it("refuses a blank title or the scratchpad's name", async () => {
    const { app, files } = createTestVault();
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();
    await expect(library.create("", "  ")).rejects.toThrow("Enter a title.");
    await expect(library.create("", "_fragments-scratchpad")).rejects.toThrow(
      "That title is reserved for the scratchpad.",
    );
    expect([...files.keys()].filter((path) => path.endsWith(".md"))).toEqual([]);
  });
});
