---
status: normative
scope: [interface, theme]
validation:
  - tests/theme.test.ts
  - tests/settings-fonts.test.ts
  - e2e/contrast.spec.mjs
related:
  - ../standards.md
---

# Interface theme

The Fragments interface follows the active Obsidian theme: its colours, its
accent and its interface font.

## Colours

- Every colour in the interface comes from the active theme's CSS variables,
  so Fragments follows light, dark and community themes without a palette of
  its own.
- `styles.css` contains no colour literals: no hex colours, no literal colour
  functions and no named colours. A mixed or relative colour must derive from
  a theme variable; a relative colour that replaces every channel with a
  number counts as a literal.
- The single exception is a mask image, which uses colour only as alpha and
  may use `black` and `transparent` alone.
- CSS system colours (such as `Canvas` and `CanvasText`) are not theme
  colours either: they appear only inside `@media (forced-colors: active)`,
  where the system supplies the palette.

## Accent

- Accent colours derive from Obsidian's interactive accent
  (`--interactive-accent`), which the accent setting drives and a theme may
  set on its own; a theme that sets only that variable is followed. Derived
  values may adjust the accent, for example its lightness or a mix toward the
  theme's text colour, but never replace it with a fixed colour.
- The accent marks fills, bars, rings, icons and link-like actions. Titles and
  labels keep the theme's text colour, including on the current scope and the
  selected snippet.

## Contrast floors

In each theme that `e2e/contrast.spec.mjs` measures (listed under
Validation), with colours drawn from the theme variables Fragments follows:

- Text, including meta, counts, placeholders, accent-coloured text and syntax
  colours, keeps at least 4.5:1 against the backdrop it is painted on.
- Edges, bars, focus rings and accent icons keep at least 3:1 against what
  they are drawn on. A popover, dialog or banner edge keeps 3:1 against both
  its own fill and the page behind it.
- Accent fills keep 3:1 against the pane, and their letters 4.5:1 against
  the fill.

## Fonts

- The interface uses Obsidian's interface font (`--font-interface`).
- Snippet text, including the editor, code previews, the scratchpad and
  recovered drafts, uses the snippet font setting, which defaults to
  Obsidian's monospace font.
- `styles.css` declares no font stack of its own: font families are limited
  to `inherit`, the interface and monospace variables, and the snippet font
  setting.

## Validation

`tests/theme.test.ts` rejects colour literals (every CSS named colour
included), system colours outside forced-colors mode and foreign font stacks
in the stylesheet. `tests/settings-fonts.test.ts` covers the snippet font setting.
`e2e/contrast.spec.mjs` measures the contrast floors in an isolated Obsidian
session on the main view, the header search results, the command palette, a
dialog and the recovered-draft banner, under Obsidian's light and dark themes,
extreme accent settings (yellow, navy, white), and simulated sepia,
Nord-like, off-white and off-black themes and themes that set only
`--interactive-accent`; it also checks that the accent's hue follows
`--interactive-accent`.
