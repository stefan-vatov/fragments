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
// Every CSS named colour (CSS Color 4), matched as a whole word in a value.
const NAMED_COLOURS =
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond
  blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk
  crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta
  darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
  darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick
  floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey
  honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
  lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
  lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow
  lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple
  mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue
  mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
  powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen
  seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal
  thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.split(/\s+/);
// CSS system colours: allowed only where forced-colors mode supplies the palette.
const SYSTEM_COLOURS = `AccentColor AccentColorText ActiveText ButtonBorder ButtonFace ButtonText
  Canvas CanvasText Field FieldText GrayText Highlight HighlightText LinkText Mark MarkText
  SelectedItem SelectedItemText VisitedText`.split(/\s+/);

/** Declaration values (property: value;), never selectors or property names. */
const declarationValues = (css: string): string[] =>
  [...css.matchAll(/[\w-]+\s*:\s*([^;{}]+);/g)].map(([, value = ""]) => value);

const wordsIn = (css: string, names: string[]): string[] =>
  declarationValues(css).flatMap(
    (value) =>
      value
        .match(/(?<![-\w])[a-z]+(?![-\w(])/gi)
        ?.filter((word) => names.some((name) => name.toLowerCase() === word.toLowerCase())) ?? [],
  );

/** The bodies of `@media (forced-colors: active)` blocks, and the stylesheet without them. */
const splitForcedColors = (css: string): { forced: string; rest: string } => {
  let forced = "";
  let rest = css;
  for (;;) {
    const start = rest.search(/@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{/);
    if (start < 0) return { forced, rest };
    const open = rest.indexOf("{", start);
    let depth = 0;
    let end = open;
    for (; end < rest.length; end++) {
      if (rest[end] === "{") depth++;
      if (rest[end] === "}" && --depth === 0) break;
    }
    forced += rest.slice(open + 1, end);
    rest = rest.slice(0, start) + rest.slice(end + 1);
  }
};
const { forced, rest: unforced } = splitForcedColors(stylesheet);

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
    expect(wordsIn(stylesheet, NAMED_COLOURS)).toEqual([]);
  });

  it("uses system colours only in forced-colors mode", () => {
    expect(forced.length).toBeGreaterThan(0);
    expect(wordsIn(unforced, SYSTEM_COLOURS)).toEqual([]);
  });

  it("recognises every named and system colour it rejects", () => {
    const sample =
      ".a { color: crimson; } .b { background: RebeccaPurple; } .c { color: whitesmoke; }";
    expect(wordsIn(sample, NAMED_COLOURS)).toEqual(["crimson", "RebeccaPurple", "whitesmoke"]);
    expect(wordsIn(".a { color: CanvasText; }", SYSTEM_COLOURS)).toEqual(["CanvasText"]);
    // Selectors, property names and theme variables are not colours.
    expect(wordsIn(".red:hover { --frag-code-tag: var(--code-tag); }", NAMED_COLOURS)).toEqual([]);
    const split = splitForcedColors(
      "@media (forced-colors: active) { .a { color: Canvas; } } .b {}",
    );
    expect(split.forced).toContain("Canvas");
    expect(split.rest).not.toContain("Canvas");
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
