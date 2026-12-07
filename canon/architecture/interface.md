---
status: normative
scope: [interface, theme]
validation:
  - tests/theme.test.ts
  - tests/settings-fonts.test.ts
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

- Accent colours derive from Obsidian's accent setting. Derived values may
  adjust the accent, for example its lightness, but never replace it with a
  fixed colour.
- The accent marks fills, bars, rings, icons and link-like actions. Titles and
  labels keep the theme's text colour, including on the current scope and the
  selected fragment.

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
Rendering under light and dark themes and custom accents is checked in an
isolated Obsidian session.
