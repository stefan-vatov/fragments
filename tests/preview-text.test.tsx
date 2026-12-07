import { describe, expect, it } from "vitest";
import { FragmentLibrary } from "../src/library";
import { createTestVault } from "./vault";

const bodyNote = (body: string, language: string): string =>
  `---\ntitle: Note\ntags: []\nstarred: false\nlanguage: "${language}"\n---\n\n${body}\n`;

const preview = async (body: string, language = "markdown"): Promise<string> => {
  const { app, addFile } = createTestVault();
  addFile("Fragments/Note.md", bodyNote(body, language), 1_000);
  const library = new FragmentLibrary(app, { folder: "Fragments" });
  await library.load();
  return library.entries()[0]?.preview ?? "";
};

describe("list previews of markdown fragments", () => {
  it("keeps a link label without leaking its target", async () => {
    expect(await preview("see [docs](https://example.com/a)")).toBe("see docs");
  });

  it("keeps an image alt text without the target", async () => {
    expect(await preview("![diagram](assets/diagram.png)")).toBe("diagram");
  });

  it("drops raw HTML tags", async () => {
    expect(await preview("<div>after<br>the break</div>")).toBe("after the break");
  });

  it("drops list and quote markers", async () => {
    expect(await preview("- first\n- second\n> quoted")).toBe("first second quoted");
  });

  it("drops emphasis and strikethrough markers", async () => {
    expect(await preview("**bold** and ~~gone~~ and _italic_")).toBe("bold and gone and italic");
  });

  it("still collapses whitespace and keeps the whole text for the row to window", async () => {
    const text = await preview(`${"word  \n".repeat(60)}tail`);
    expect(text).toBe(`${"word ".repeat(60)}tail`);
  });
});

describe("list previews of other languages", () => {
  it("keeps code and plain text verbatim, whitespace collapsed", async () => {
    expect(await preview('<div class="card"><h1>Title</h1></div>', "html")).toBe(
      '<div class="card"><h1>Title</h1></div>',
    );
    expect(await preview("echo `date` > log\n# comment", "bash")).toBe(
      "echo `date` > log # comment",
    );
    expect(await preview("**stars**   and [a](b)", "plaintext")).toBe("**stars** and [a](b)");
  });

  it("re-derives the preview when the language changes", async () => {
    const { app, addFile, files } = createTestVault();
    const file = addFile("Fragments/Note.md", bodyNote("**bold**", "plaintext"), 1_000);
    const library = new FragmentLibrary(app, { folder: "Fragments" });
    await library.load();
    expect(library.entries()[0]?.preview).toBe("**bold**");
    const entry = files.get("Fragments/Note.md");
    if (entry) entry.text = bodyNote("**bold**", "markdown");
    await library.refresh(file);
    expect(library.entries()[0]?.preview).toBe("bold");
  });
});
