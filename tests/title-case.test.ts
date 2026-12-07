import { describe, expect, it } from "vitest";
import { FragmentLibrary } from "../src/library";
import { createTestVault } from "./vault";

const note = (title: string): string =>
  `---\ntitle: ${title}\ntags: []\nstarred: false\nlanguage: "plaintext"\n---\n\nbody\n`;

// Titles are taken without regard to case: on macOS and Windows "Taken.md" and
// "TAKEN.md" are one file, so the vault must not hold both on Linux either.
describe("a title taken in another case", () => {
  const setup = async () => {
    const vault = createTestVault();
    vault.addFile("Fragments/Taken.md", note("Taken"), 1_000);
    vault.addFile("Fragments/Other.md", note("Other"), 2_000);
    const library = new FragmentLibrary(vault.app, { folder: "Fragments" });
    await library.load();
    return { ...vault, library };
  };

  it("gets a number on rename", async () => {
    const { library, files } = await setup();
    expect(await library.renameTitled("Fragments/Other.md", "TAKEN")).toEqual({
      path: "Fragments/TAKEN (1).md",
      title: "TAKEN (1)",
    });
    expect(files.has("Fragments/TAKEN.md")).toBe(false);
  });

  it("lets a note change the case of its own title", async () => {
    const { library } = await setup();
    expect(await library.renameTitled("Fragments/Taken.md", "TAKEN")).toEqual({
      path: "Fragments/TAKEN.md",
      title: "TAKEN",
    });
  });

  it("counts a file whose name differs only in case", async () => {
    const { library, addFile } = await setup();
    addFile("Fragments/notes.md", note("Something else"), 3_000);
    await library.load();
    expect((await library.renameTitled("Fragments/Other.md", "Notes")).path).toBe(
      "Fragments/Notes (1).md",
    );
  });

  it("gets a number on create and move", async () => {
    const { library, addFile } = await setup();
    expect(await library.create("", "taken")).toBe("Fragments/taken (1).md");
    addFile("Fragments/Shell/other.md", note("other"), 4_000);
    await library.load();
    expect(await library.moveTitled("Fragments/Other.md", "Shell")).toEqual({
      path: "Fragments/Shell/Other (1).md",
      title: "Other (1)",
    });
  });
});
