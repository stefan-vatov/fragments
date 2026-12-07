import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom's import.meta.url is not a file URL; vitest runs from the repo root.
const source = readFileSync(join(process.cwd(), "styles.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/white-space/g, "");

/** Mask images use colour only as alpha; black and transparent are their only colours. */
const MASK = /mask-image:[^;]+;/g;
const masks = source.match(MASK) ?? [];
const stylesheet = source.replace(MASK, "");

/** A colour function call with up to two levels of nested parentheses in its arguments. */
const COLOUR_FUNCTION =
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/gi;
const RELATIVE_FROM_VARIABLE = /^\s*from\s+var\(--[\w-]+\)/;
const NAMED_COLOUR =
  /:[^;{}]*(?<![-\w])(?:white|black|gr[ae]y|silver|red|green|blue|yellow|orange|purple|pink|navy|teal)(?![-\w])/gi;

/**
 * Colour functions other than relative colours derived from a theme variable, and relative
 * colours that replace every channel with a number (a literal in disguise).
 */
const literalColourFunctions = (css: string): string[] =>
  [...css.matchAll(COLOUR_FUNCTION)]
    .filter(([, args = ""]) => {
      if (!RELATIVE_FROM_VARIABLE.test(args)) {
        return true;
      }
      const channels = args.replace(RELATIVE_FROM_VARIABLE, "").replace(/var\(--[\w-]+\)/g, "");
      return !/(?<![-\w])[a-z](?![-\w(])/i.test(channels);
    })
    .map(([call]) => call);

describe("theme stylesheet", () => {
  it("takes every colour from the Obsidian theme instead of colour literals", () => {
    expect(stylesheet.match(/#[\da-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(literalColourFunctions(stylesheet)).toEqual([]);
    expect(stylesheet.match(NAMED_COLOUR) ?? []).toEqual([]);
  });

  it("uses colour in mask images only as alpha", () => {
    expect(masks.length).toBeGreaterThan(0);
    for (const mask of masks) {
      expect(mask.match(/#[\da-f]{3,8}\b/gi) ?? []).toEqual([]);
      expect(literalColourFunctions(mask)).toEqual([]);
      const words = mask.match(/(?<![-\w])[a-z]+(?![-\w(])/gi) ?? [];
      expect(
        words.filter(
          (word) =>
            !/^(?:mask|image|to|left|right|top|bottom|black|transparent|calc|px)$/i.test(word),
        ),
      ).toEqual([]);
    }
  });

  it("uses the user's Obsidian fonts instead of a font stack of its own", () => {
    expect(
      [...stylesheet.matchAll(/font-family:\s*([^;]+);/g)]
        .map(([, family = ""]) => family.replace(/\s*!important$/, "").trim())
        .filter(
          (family) =>
            !/^(?:inherit|var\(--font-(?:interface|monospace)\)|var\(--frag-snippet-font, var\(--font-monospace\)\))$/.test(
              family,
            ),
        ),
    ).toEqual([]);
    expect(stylesheet.match(/\bfont:(?!\s*inherit;)[^;]+;/g) ?? []).toEqual([]);
  });
});
