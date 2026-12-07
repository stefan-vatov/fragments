// One-line row previews. Only a markdown fragment loses Markdown syntax, and
// only syntax that cannot be code: a lone `*`, `_`, `~`, `#`, `[`, `<` or `>`
// stays. Every other language keeps its characters as written.

const FENCE = /^\s*(```|~~~)/;
// Four spaces or a tab start an indented code line when it does not continue
// a paragraph: after a blank line, at the start, or after another code line.
const INDENTED = /^(?: {4}|\t)/;
// Element names that read as markup, never as a generic (`<T>`, `Vec<u8>`).
const HTML_TAGS =
  "a|abbr|b|blockquote|br|code|dd|del|details|div|dl|dt|em|figcaption|figure|font|h[1-6]|hr|i|img|ins|kbd|li|mark|ol|p|picture|pre|s|section|small|source|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|tr|u|ul|video";
const HTML_TAG = new RegExp(`</?(?:${HTML_TAGS})(?=[\\s>/])[^>]*>`, "g");
const LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
// A paired marker around text that touches it on both sides, as Markdown
// requires: `**bold**`, `~~gone~~`, `` `code` ``, but not `a ** 2`.
const PAIRED = /(\*\*|~~|`)(?=\S)(.+?)(?<=\S)\1/g;
// Single `*` or `_` emphasis must stand apart from word characters, so
// `snake_case`, `*.log` and `a * b` stay. `__dunder__` names stay too.
const SINGLE = /(^|[^\w*])([*_])(?=[^\s*_])([^*_]*?[^\s*_])\2(?![\w*])/g;
const STRONG_UNDERSCORE = /(^|\W)__(?=\S)([^_]*?\s[^_]*?)(?<=\S)__(?!\w)/g;
const LINE_PREFIX = /^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/;

const proseLine = (line: string): string => {
  let text = line;
  // Quotes can nest and wrap list items: `> - [x] done`.
  for (let previous = ""; previous !== text;) {
    previous = text;
    text = text.replace(LINE_PREFIX, "");
  }
  return text
    .replace(LINK, "$1")
    .replace(HTML_TAG, " ")
    .replace(PAIRED, "$2")
    .replace(STRONG_UNDERSCORE, "$1$2")
    .replace(SINGLE, "$1$3");
};

// The language id, label and alias of Markdown, as a fragment's frontmatter
// may spell it.
const isMarkdown = (language: string): boolean =>
  ["markdown", "md"].includes(language.trim().toLowerCase());

const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * A fragment's text on one line, whitespace collapsed; a list row shows part
 * of it. Markdown prose syntax is removed for a markdown fragment only.
 */
export const plainPreview = (body: string, language: string): string => {
  if (!isMarkdown(language)) return collapse(body);
  const kept: string[] = [];
  let fenced = false;
  // Whether the line before could not be continued as a paragraph (start,
  // blank, or indented code), so an indented line here is code.
  let blockStart = true;
  let indented = false;
  for (const line of body.split(/\r?\n/)) {
    if (!fenced && FENCE.test(line)) {
      // The fence line carries only the marker and a language name.
      fenced = true;
      continue;
    }
    if (fenced) {
      if (FENCE.test(line)) {
        fenced = false;
        blockStart = true;
        indented = false;
      } else kept.push(line);
      continue;
    }
    const blank = line.trim() === "";
    indented = !blank && INDENTED.test(line) && (blockStart || indented);
    kept.push(indented || blank ? line : proseLine(line));
    blockStart = blank || indented;
  }
  return collapse(kept.join(" "));
};
