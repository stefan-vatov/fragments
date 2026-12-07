import { describe, expect, it } from "vitest";
import { plainPreview } from "../src/preview";

describe("row preview text for markdown fragments", () => {
  it.each([
    ["git reset HEAD~1", "git reset HEAD~1"],
    ["def __init__(self):", "def __init__(self):"],
    ["def f(xs: list[str]) -> int:", "def f(xs: list[str]) -> int:"],
    ["function id<T>(x: T): T", "function id<T>(x: T): T"],
    ["const area = Math.PI * shape.r ** 2;", "const area = Math.PI * shape.r ** 2;"],
    ["const f = (a) => a;", "const f = (a) => a;"],
    [":root { --bg: #fff; }", ":root { --bg: #fff; }"],
    ["proxy_pass http://app;", "proxy_pass http://app;"],
    ["*.log", "*.log"],
    ["let v: Vec<u8> = Vec::new();", "let v: Vec<u8> = Vec::new();"],
    ["snake_case_name and a * b", "snake_case_name and a * b"],
  ])("keeps code characters: %s", (body, expected) => {
    expect(plainPreview(body, "markdown")).toBe(expected);
  });

  it("drops fence lines and keeps fenced code verbatim", () => {
    expect(plainPreview("```python\nprint(*args, **kwargs)\n```\nafter", "markdown")).toBe(
      "print(*args, **kwargs) after",
    );
    expect(plainPreview("~~~\n# not a heading\n~~~", "markdown")).toBe("# not a heading");
  });

  it("keeps indented code verbatim", () => {
    expect(
      plainPreview("Match names:\n\n    ^_[a-z]+_$\n\tlet *p = &x;\n\nThen **go**", "markdown"),
    ).toBe("Match names: ^_[a-z]+_$ let *p = &x; Then go");
    expect(plainPreview("    # not a heading\n\n    _kept_", "markdown")).toBe(
      "# not a heading _kept_",
    );
    // An indented line that continues a paragraph is prose, as in Markdown.
    expect(plainPreview("Some **bold**\n    and _more_", "markdown")).toBe("Some bold and more");
  });

  it("strips Markdown prose syntax", () => {
    expect(plainPreview("# Title\n## Sub", "markdown")).toBe("Title Sub");
    expect(plainPreview("**bold**, __strong words__ and `code`", "markdown")).toBe(
      "bold, strong words and code",
    );
    expect(plainPreview("**bold** and ~~gone~~ and _italic_", "markdown")).toBe(
      "bold and gone and italic",
    );
    expect(plainPreview("- [x] 🚀 ship\n- [ ] test\n1. first", "markdown")).toBe(
      "🚀 ship test first",
    );
    expect(plainPreview("> - quoted item", "markdown")).toBe("quoted item");
  });

  it("keeps link labels and image alt text without their targets", () => {
    expect(
      plainPreview("see [docs](https://example.com/a) and ![diagram](d.png)", "markdown"),
    ).toBe("see docs and diagram");
  });

  it("removes real HTML tags only", () => {
    expect(plainPreview('<div class="x">after<br>the break</div>', "markdown")).toBe(
      "after the break",
    );
    expect(plainPreview("<details><summary>More</summary>text</details>", "markdown")).toBe(
      "More text",
    );
    expect(plainPreview("Map<Key, Props> and <T>", "markdown")).toBe("Map<Key, Props> and <T>");
  });

  it("collapses whitespace and keeps the whole text for the row to window", () => {
    const text = plainPreview(`word\n\n\tword ${"x".repeat(400)}`, "markdown");
    expect(text).toBe(`word word ${"x".repeat(400)}`);
  });
});

describe("row preview text for other languages", () => {
  it.each([
    ["html", '<div class="card"><h1>Title</h1><p>Body</p></div>'],
    ["bash", "echo `date` > log"],
    ["javascript", 'const re = "^_[a-z]+_$"; const s = "*x*"; // **not bold**'],
    ["plaintext", "**literally stars** and [a](b)"],
    ["python", "# a comment, not a heading"],
    ["unknown-language", "- [x] stays"],
  ])("keeps every character of %s verbatim", (language, body) => {
    expect(plainPreview(body, language)).toBe(body);
  });

  it("keeps fence lines and collapses whitespace", () => {
    expect(plainPreview("```js\n  const a = 1;\r\n\n\t```  ", "javascript")).toBe(
      "```js const a = 1; ```",
    );
  });

  it("reads the markdown language in any spelling", () => {
    expect(plainPreview("**bold**", "Markdown")).toBe("bold");
    expect(plainPreview("**bold**", " md ")).toBe("bold");
    expect(plainPreview("**bold**", "markdownish")).toBe("**bold**");
  });
});
