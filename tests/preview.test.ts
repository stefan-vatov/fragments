import { describe, expect, it } from "vitest";
import { plainPreview } from "../src/preview";

describe("row preview text", () => {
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
    expect(plainPreview(body)).toBe(expected);
  });

  it("drops fence lines and keeps fenced code verbatim", () => {
    expect(plainPreview("```python\nprint(*args, **kwargs)\n```\nafter")).toBe(
      "print(*args, **kwargs) after",
    );
    expect(plainPreview("~~~\n# not a heading\n~~~")).toBe("# not a heading");
  });

  it("strips Markdown prose syntax", () => {
    expect(plainPreview("# Title\n## Sub")).toBe("Title Sub");
    expect(plainPreview("**bold**, __strong words__ and `code`")).toBe(
      "bold, strong words and code",
    );
    expect(plainPreview("**bold** and ~~gone~~ and _italic_")).toBe("bold and gone and italic");
    expect(plainPreview("- [x] 🚀 ship\n- [ ] test\n1. first")).toBe("🚀 ship test first");
    expect(plainPreview("> - quoted item")).toBe("quoted item");
  });

  it("keeps link labels and image alt text without their targets", () => {
    expect(plainPreview("see [docs](https://example.com/a) and ![diagram](d.png)")).toBe(
      "see docs and diagram",
    );
  });

  it("removes real HTML tags only", () => {
    expect(plainPreview('<div class="x">after<br>the break</div>')).toBe("after the break");
    expect(plainPreview("<details><summary>More</summary>text</details>")).toBe("More text");
    expect(plainPreview("Map<Key, Props> and <T>")).toBe("Map<Key, Props> and <T>");
  });

  it("collapses whitespace and caps the length", () => {
    const text = plainPreview(`word\n\n\tword ${"x".repeat(400)}`);
    expect(text.startsWith("word word x")).toBe(true);
    expect(text.length).toBe(140);
  });
});
