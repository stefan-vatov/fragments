import { test, expect, libraryRoot } from "./fixtures.mjs";
import { THEMES, accentHues, measure } from "./contrast-measure.mjs";

// The contrast floors in canon/architecture/interface.md: text at least 4.5:1
// on the backdrop it is painted on; edges, bars and rings at least 3:1, a
// container edge against both its own fill and the page behind it. Each theme
// is Obsidian's light or dark theme with an accent setting, or with the
// variables a community theme (sepia, Nord-like, off-white, off-black, or one
// that sets only --interactive-accent) puts on the body.

const sample = [
  "// comment line",
  'import { Effect } from "effect";',
  "const answer: number = 42; /* block */",
  "export function greet(name: string): string {",
  "  return `hi ${name}` + 'x' + true + null;",
  "}",
  "class Box<T> { value?: T; @dec() method() { return /re+/g; } }",
].join("\n");

const search = (page) => page.getByRole("textbox", { name: "Search snippets", exact: true });
const editor = (page) => page.getByRole("textbox", { name: "Snippet text", exact: true });

async function choose(page, name) {
  await search(page).fill(name);
  await page
    .getByRole("listbox", { name: "Snippets", exact: true })
    .getByRole("option", { name: new RegExp(name) })
    .first()
    .click();
  await search(page).fill("");
  await page.getByRole("button", { name: "Edit snippet", exact: true }).click();
  await expect(editor(page)).toBeEditable();
}

let restore = null;

test.beforeEach(async ({ app, session }) => {
  restore = await session.host.evaluate(() => ({
    theme: app.getTheme(),
    accent: app.getAccentColor(),
  }));
  await app.keyboard.press("Escape");
  await app
    .getByRole("navigation", { name: "Fragments navigation" })
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await session.host.evaluate(async (path) => {
    const previous = app.vault.getAbstractFileByPath(path);
    if (previous) await app.vault.delete(previous);
    await app.vault.create(
      path,
      `---\ntitle: "Contrast sample"\ntags: ["contrast"]\nstarred: false\nlanguage: typescript\n---\n\nSample\n`,
    );
  }, `${libraryRoot}/Contrast sample.md`);
});

test.afterEach(async ({ app, session }) => {
  await app.evaluate(() => {
    for (const name of window.__fragmentsContrastVars ?? [])
      document.body.style.removeProperty(name);
    window.__fragmentsContrastVars = [];
  });
  await session.host.evaluate(({ theme, accent }) => {
    app.changeTheme(theme);
    app.setAccentColor(accent);
  }, restore);
});

for (const [name, [theme, accent, variables]] of Object.entries(THEMES)) {
  test(`contrast floors hold: ${name}`, async ({ app, session }) => {
    await session.host.evaluate(
      ({ theme, accent }) => {
        app.changeTheme(theme);
        app.setAccentColor(accent);
      },
      { theme, accent },
    );
    await app.evaluate((variables) => {
      window.__fragmentsContrastVars = Object.keys(variables);
      for (const [key, value] of Object.entries(variables))
        document.body.style.setProperty(key, value);
    }, variables);

    await choose(app, "Contrast sample");
    await editor(app).fill(sample);
    await expect(
      app.locator(".fragments-highlight-editor pre .hljs-keyword").first(),
    ).toBeVisible();
    await app.mouse.move(1, 999);
    const rows = await app.evaluate(measure, "main");

    // A theme that sets only --interactive-accent is followed.
    const hues = await app.evaluate(accentHues);
    if (hues.interactive.chroma > 0.05) {
      const apart = Math.abs(hues.accent.hue - hues.interactive.hue) % 360;
      expect(Math.min(apart, 360 - apart), "accent hue follows --interactive-accent").toBeLessThan(
        15,
      );
    }

    await app.getByRole("button", { name: "Search all snippets", exact: true }).click();
    await app
      .getByRole("combobox", { name: "Search all snippets by title or tag", exact: true })
      .fill("Playwright");
    await expect(app.locator(".fragments-global-results")).toBeVisible();
    rows.push(...(await app.evaluate(measure, "global")));
    await app.keyboard.press("Escape");
    await app.keyboard.press("Escape");
    await app.keyboard.press("Escape");

    await app.getByRole("button", { name: "Command palette", exact: true }).click();
    await expect(app.locator(".fragments-palette")).toBeVisible();
    rows.push(...(await app.evaluate(measure, "palette")));
    await app.keyboard.press("Escape");

    await app.getByRole("button", { name: "New collection", exact: true }).click();
    await expect(app.locator(".fragments-small-dialog")).toBeVisible();
    rows.push(...(await app.evaluate(measure, "dialog")));
    await app.keyboard.press("Escape");

    await editor(app).fill(`${sample}\n// unsaved`);
    await session.host.evaluate(async (path) => {
      const file = app.vault.getAbstractFileByPath(path);
      if (file) await app.vault.delete(file);
    }, `${libraryRoot}/Contrast sample.md`);
    await expect(app.locator(".fragments-recovered")).toBeVisible();
    rows.push(...(await app.evaluate(measure, "recovered")));
    await app.getByRole("button", { name: "Dismiss", exact: true }).click();

    const failures = rows
      .filter((row) => row.ratio === null || row.ratio < row.min)
      .map((row) => `${row.name}: ${row.ratio} < ${row.min}`);
    expect(failures).toEqual([]);
    expect(rows.length).toBeGreaterThan(40);
  });
}
