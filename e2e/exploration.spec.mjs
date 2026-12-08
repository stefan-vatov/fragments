import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test, expect, libraryRoot } from "./fixtures.mjs";

const title = (page) => page.getByRole("textbox", { name: "Snippet title", exact: true });
const editor = (page) => page.getByRole("textbox", { name: "Snippet text", exact: true });
const search = (page) => page.getByRole("textbox", { name: "Search snippets", exact: true });
const navigation = (page) => page.getByRole("navigation", { name: "Fragments navigation" });
const row = (page, name) =>
  page
    .getByRole("listbox", { name: "Snippets", exact: true })
    .getByRole("option")
    .filter({
      has: page.locator(".fragments-result-name").getByText(name, { exact: true }),
    });
const disk = (session, path) => join(session.root, "Fragments Test", libraryRoot, path);
const readNote = async (path) => {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
};

async function choose(page, name) {
  await search(page).fill(name);
  await row(page, name).click();
  await search(page).fill("");
  await page.getByRole("button", { name: /^Edit snippet/ }).click();
  await expect(editor(page)).toBeEditable();
}

test.beforeEach(async ({ app }) => {
  await app.keyboard.press("Escape");
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await search(app).fill("");
});

test("deleting the file externally keeps the draft and offers recovery", async ({
  app,
  session,
}) => {
  await choose(app, "Playwright conflict");
  const path = `${libraryRoot}/Conflict.md`;
  const draft = "Unsaved draft kept after external delete.";
  await editor(app).fill(draft);
  await expect(app.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await session.host.evaluate(async (path) => {
    const file = app.vault.getAbstractFileByPath(path);
    if (file) await app.vault.delete(file);
  }, path);
  await expect(app.getByText(/unsaved draft of the deleted snippet .* was kept/i)).toBeVisible();
  await expect(app.getByRole("button", { name: "Copy draft", exact: true })).toBeVisible();
  // Focus left with the deleted note's text: it lands on the list row the
  // editor moved on to, not on another note's text or the document body.
  await expect(
    app
      .getByRole("listbox", { name: "Snippets", exact: true })
      .getByRole("option", { selected: true }),
  ).toBeFocused();
  await expect
    .poll(() =>
      session.host.evaluate((path) => app.vault.getAbstractFileByPath(path) === null, path),
    )
    .toBe(true);
  // Dismissing the last draft removes its button; focus moves to the text on screen.
  await app.getByRole("button", { name: "Dismiss", exact: true }).press("Enter");
  await expect(app.getByRole("button", { name: "Copy draft", exact: true })).toHaveCount(0);
  await expect(editor(app)).toBeFocused();
});

test("trash removes the open note and moves selection on", async ({ app, session }) => {
  await choose(app, "Playwright rename source");
  await app.evaluate(() => {
    window.__fragmentsQaConfirm = window.confirm;
    window.confirm = () => true;
  });
  try {
    await app.getByRole("button", { name: "Move to trash", exact: true }).click();
    await expect(row(app, "Playwright rename source")).toHaveCount(0);
    await expect
      .poll(() =>
        session.host.evaluate(
          (path) => app.vault.getAbstractFileByPath(path) === null,
          `${libraryRoot}/Rename source.md`,
        ),
      )
      .toBe(true);
    await expect(app.getByRole("button", { name: /^Edit snippet/ })).toBeVisible();
  } finally {
    await app.evaluate(() => {
      window.confirm = window.__fragmentsQaConfirm;
      delete window.__fragmentsQaConfirm;
    });
  }
});

test("filters, sort and combined search stay consistent", async ({ app }) => {
  await choose(app, "Playwright desk");
  await app.getByRole("button", { name: "Star", exact: true, pressed: false }).click();
  await navigation(app)
    .getByRole("button", { name: /^Starred/ })
    .click();
  await expect(row(app, "Playwright desk")).toBeVisible();
  await expect(
    app.getByRole("listbox", { name: "Snippets", exact: true }).getByRole("option"),
  ).toHaveCount(1);
  await navigation(app)
    .getByRole("button", { name: /^Recent/ })
    .click();
  await expect(row(app, "Playwright conflict")).toBeVisible();
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await search(app).fill("saffron telescope");
  await expect(row(app, "Playwright desk")).toBeVisible();
  await navigation(app).getByRole("button", { name: "#qa-desk 1" }).click();
  await expect(
    app.getByRole("listbox", { name: "Snippets", exact: true }).getByRole("option"),
  ).toHaveCount(1);
  await search(app).fill("no-such-fragment");
  await expect(
    app.getByText("No snippets match “no-such-fragment”", { exact: true }),
  ).toBeVisible();
  await app.getByRole("button", { name: "All", exact: true }).click();
  await search(app).fill("");
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  const sort = app.getByRole("button", { name: /^Sort: / });
  if ((await sort.textContent()).includes("Recent")) await sort.click();
  await expect(sort).toContainText("Name");
  await expect
    .poll(
      async () =>
        (await app
          .getByRole("listbox", { name: "Snippets", exact: true })
          .getByRole("option")
          .first()
          .textContent()) ?? "",
    )
    .toContain("Playwright conflict");
});

test("notes without or with broken frontmatter keep their shape", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    await app.vault.create(`${root}/Bare note.md`, "Bare body.\n");
    await app.vault.create(
      `${root}/Broken note.md`,
      '---\ntitle: "Unclosed\ntags: [a, b\n---\n\nBroken body.\n',
    );
  }, libraryRoot);
  await expect(row(app, "Bare note")).toBeVisible();
  await choose(app, "Bare note");
  await editor(app).fill("Edited bare body.");
  await expect.poll(() => readNote(disk(session, "Bare note.md"))).toBe("Edited bare body.");
  await app.getByRole("button", { name: "+ tag", exact: true }).click();
  await app.getByRole("textbox", { name: "Edit tags", exact: true }).fill("baretag");
  await app.getByRole("textbox", { name: "Edit tags", exact: true }).press("Enter");
  await expect.poll(() => readNote(disk(session, "Bare note.md"))).toContain("baretag");
  await expect.poll(() => readNote(disk(session, "Bare note.md"))).toContain("Edited bare body.");
  await choose(app, "Broken note");
  await expect(title(app)).toHaveValue("Broken note");
  await expect(editor(app)).toHaveValue("Broken body.\n");
});

test("moving a note with a dirty draft keeps the draft in the new collection", async ({
  app,
  session,
}) => {
  await choose(app, "Playwright global target");
  await editor(app).fill("Draft travels with the collection move.");
  await expect(app.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await app.getByRole("combobox", { name: "Collection", exact: true }).selectOption("Examples");
  await expect.poll(() => readNote(disk(session, "Other/Global target.md"))).toBe("");
  await expect
    .poll(() => readNote(disk(session, "Examples/Global target.md")))
    .toContain("Draft travels with the collection move.");
  await expect(editor(app)).toHaveValue("Draft travels with the collection move.");
  await expect(app.getByRole("combobox", { name: "Collection", exact: true })).toHaveValue(
    "Examples",
  );
});

test("tag editing cancels on Escape and commits on Enter", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  const tags = app.getByRole("textbox", { name: "Edit tags", exact: true });
  if ((await tags.count()) === 0) {
    await app.getByRole("button", { name: "+ tag", exact: true }).click();
  }
  await tags.fill("cancelledtag");
  await tags.press("Escape");
  await expect(tags).toHaveCount(0);
  await expect
    .poll(() => readNote(disk(session, "Examples/Desk.md")))
    .not.toContain("cancelledtag");
  await app.getByRole("button", { name: "+ tag", exact: true }).click();
  await app.getByRole("textbox", { name: "Edit tags", exact: true }).fill("committedtag");
  await app.getByRole("textbox", { name: "Edit tags", exact: true }).press("Enter");
  await expect.poll(() => readNote(disk(session, "Examples/Desk.md"))).toContain("committedtag");
});

test("a long tag note stops at two lines, moves nothing and lets clicks reach the text", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    await app.vault.create(
      `${root}/Tag note.md`,
      '---\ntitle: "Playwright tag note"\ntags: [alpha, beta, gamma, delta, epsilon]\n---\n\nFirst line of the text\nsecond line\n',
    );
  }, libraryRoot);
  await choose(app, "Playwright tag note");
  await app.getByRole("button", { name: "+ tag", exact: true }).click();
  await app
    .getByRole("textbox", { name: "Edit tags", exact: true })
    .fill("alphabetical, betamax, gammaray, deltawing, epsilonzz");
  await app.getByRole("textbox", { name: "Edit tags", exact: true }).press("Enter");
  // The live region keeps the whole note; only its painted box stops at two lines.
  const note = app.locator(".fragments-properties").getByRole("status", { includeHidden: true });
  await expect(note).toHaveText(/^Replaced #alpha with #alphabetical .* #epsilonzz$/);
  const box = await note.boundingBox();
  expect(box.height).toBeLessThanOrEqual(32);
  const shown = await editor(app).boundingBox();
  // A click on the note's lower edge, over the text's top padding, lands in the text.
  await app.mouse.click(box.x + 40, box.y + box.height - 3);
  await expect(editor(app)).toBeFocused();
  await app.keyboard.press("Control+End");
  await app.keyboard.type("!");
  await expect(editor(app)).toHaveValue("First line of the text\nsecond line\n!");
  // The note clears once focus has left the tags, and the text stays put.
  await expect(note).toHaveText("", { timeout: 8_000 });
  expect((await editor(app).boundingBox()).y).toBe(shown.y);
});

test("collection names reject whitespace and duplicates without side effects", async ({
  app,
  session,
}) => {
  const dialog = () => app.getByRole("dialog", { name: "New collection", exact: true });
  const name = () => dialog().getByRole("textbox", { name: "Collection name", exact: true });
  const directories = () =>
    session.host.evaluate(
      (root) =>
        (app.vault.getAbstractFileByPath(root)?.children ?? [])
          .filter((child) => child.children)
          .map((child) => child.name)
          .sort(),
      libraryRoot,
    );
  const before = await directories();
  await app.getByRole("button", { name: "New collection", exact: true }).click();
  await name().fill("   ");
  await name().press("Enter");
  await expect(dialog()).toBeVisible();
  expect(await directories()).toEqual(before);
  // An existing collection, in any case, is refused in place.
  await name().fill("examples");
  await name().press("Enter");
  await expect(
    dialog()
      .getByRole("alert")
      .filter({ hasText: "A collection named “Examples” already exists." }),
  ).toBeVisible();
  await expect(name()).toBeFocused();
  expect(await directories()).toEqual(before);
  await name().press("Escape");
  await expect(dialog()).toHaveCount(0);
  expect(await directories()).toEqual(before);
});

test("keyboard arrows move the selection and Enter opens the fragment", async ({ app }) => {
  await search(app).fill("Playwright");
  const rows = app.getByRole("listbox", { name: "Snippets", exact: true }).getByRole("option");
  const names = app.locator(".fragments-result-name");
  const before = await names.first().textContent();
  await rows.first().click();
  await app.locator(".fragments-results").click({ position: { x: 30, y: 12 } });
  await app.keyboard.press("ArrowDown");
  const selected = await app
    .locator(".fragments-result.is-selected .fragments-result-name")
    .textContent();
  expect(selected).not.toBe(before);
  await app.keyboard.press("Enter");
  await expect(title(app)).toHaveValue(selected ?? "");
});

test("cancelling trash keeps the note and the selection", async ({ app, session }) => {
  await choose(app, "Playwright rename source");
  const path = `${libraryRoot}/Rename source.md`;
  await app.evaluate(() => {
    window.__fragmentsQaConfirm = window.confirm;
    window.confirm = () => false;
  });
  try {
    await app.getByRole("button", { name: "Move to trash", exact: true }).click();
    await expect(row(app, "Playwright rename source")).toBeVisible();
    await expect(title(app)).toHaveValue("Playwright rename source");
    await expect
      .poll(() =>
        session.host.evaluate((path) => app.vault.getAbstractFileByPath(path) !== null, path),
      )
      .toBe(true);
  } finally {
    await app.evaluate(() => {
      window.confirm = window.__fragmentsQaConfirm;
      delete window.__fragmentsQaConfirm;
    });
  }
});

test("renaming onto an existing title creates a unique note instead of overwriting", async ({
  app,
  session,
}) => {
  await choose(app, "Playwright rename source");
  await title(app).fill("Playwright desk");
  await app.keyboard.press("Enter");
  await expect.poll(() => title(app).inputValue()).toBe("Playwright desk (1)");
  await expect
    .poll(() => readNote(disk(session, "Examples/Desk.md")))
    .toContain("A saffron telescope sits on this desk.");
  await expect
    .poll(() => readNote(disk(session, "Playwright desk (1).md")))
    .toContain("Rename identity body.");
});

test("empty library creates a first fragment from the empty state", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    const folder = app.vault.getAbstractFileByPath(root);
    for (const child of [...folder.children]) await app.vault.delete(child, true);
  }, libraryRoot);
  await expect(
    app.getByText("Choose a snippet or create one to begin.", { exact: true }),
  ).toBeVisible();
  await expect(app.locator(".fragments-result")).toHaveCount(0);
  await app.getByRole("main").getByRole("button", { name: "New snippet", exact: true }).click();
  await expect(title(app)).toHaveValue(/Untitled snippet/);
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getAbstractFileByPath(`${root}/Untitled snippet.md`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
});

test("editing a CRLF note keeps its line endings", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    await app.vault.create(
      `${root}/CRLF note.md`,
      "---\r\ntitle: CRLF note\r\ntags: []\r\nlanguage: plaintext\r\n---\r\n\r\nline one\r\nline two\r\n",
    );
  }, libraryRoot);
  await choose(app, "CRLF note");
  await editor(app).fill("edited crlf body");
  await expect
    .poll(async () =>
      session.host.evaluate(async (path) => {
        const file = app.vault.getAbstractFileByPath(path);
        return file ? await app.vault.adapter.read(file.path) : "";
      }, `${libraryRoot}/CRLF note.md`),
    )
    .toContain("\r\n---\r\n\r\nedited crlf body");
});

test("moving a duplicate title into a collection keeps both notes", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    const create = async (path, title, body) =>
      app.vault.create(
        path,
        `---\ntitle: ${JSON.stringify(title)}\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\n${body}`,
      );
    await create(`${root}/Dup.md`, "Dup title", "root dup body");
    await create(`${root}/Examples/Dup.md`, "Dup title", "examples dup body");
  }, libraryRoot);
  await search(app).fill("Dup title");
  const source = app.locator(`[role="option"][data-path="${libraryRoot}/Dup.md"]`);
  await expect(source).toHaveCount(1);
  await source.click();
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
    "title",
    `${libraryRoot}/Dup.md`,
  );
  await app.getByRole("combobox", { name: "Collection", exact: true }).selectOption("Examples");
  await expect(title(app)).toHaveValue("Dup title (1)");
  await expect
    .poll(() => readNote(disk(session, "Examples/Dup.md")))
    .toContain("examples dup body");
  await expect
    .poll(() => readNote(disk(session, "Examples/Dup title (1).md")))
    .toContain("root dup body");
});

test("external frontmatter edits refresh and survive a body save", async ({ app, session }) => {
  const note = `${libraryRoot}/Ext Title.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Ext Title\ntags: [first]\nstarred: false\nlanguage: plaintext\n---\n\nbody for external title test",
    );
  }, note);
  await choose(app, "Ext Title");
  await expect(title(app)).toHaveValue("Ext Title");
  await session.host.evaluate(async (path) => {
    const file = app.vault.getAbstractFileByPath(path);
    await app.vault.process(file, (text) =>
      text
        .replace("title: Ext Title", "title: Externally Renamed")
        .replace("tags: [first]", "tags: [first, second]"),
    );
  }, note);
  await expect(title(app)).toHaveValue("Externally Renamed");
  await expect(app.locator("main")).toContainText("#second");
  await editor(app).fill("body saved after external title change");
  await expect
    .poll(() => readNote(disk(session, "Ext Title.md")))
    .toContain("title: Externally Renamed");
  await expect
    .poll(() => readNote(disk(session, "Ext Title.md")))
    .toContain("body saved after external title change");
});

test("a non-string or duplicated frontmatter title falls back to the filename", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    const files = {
      "num title.md": "---\ntitle: 12345\ntags: []\nlanguage: plaintext\n---\n\nnumber title body",
      "dup title.md":
        "---\ntitle: First\ntitle: Second\ntags: []\nlanguage: plaintext\n---\n\ndup body",
      "null title.md": "---\ntitle: null\ntags: []\nlanguage: plaintext\n---\n\nnull body",
    };
    for (const [file, text] of Object.entries(files))
      await app.vault.create(`${root}/${file}`, text);
  }, libraryRoot);
  await expect.poll(() => readNote(disk(session, "num title.md"))).toContain("number title body");
  await choose(app, "num title");
  await expect(title(app)).toHaveValue("num title");
  await choose(app, "dup title");
  await expect(title(app)).toHaveValue("dup title");
  await choose(app, "null title");
  await expect(title(app)).toHaveValue("null title");
});

test("deeply nested collection notes are indexed and listed", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    for (const folder of [`${root}/deep`, `${root}/deep/a`, `${root}/deep/a/b`])
      await app.vault.createFolder(folder);
    await app.vault.create(
      `${root}/deep/a/b/Deep note.md`,
      "---\ntitle: Deep note\ntags: [deep]\nlanguage: plaintext\n---\n\ndeep body",
    );
  }, libraryRoot);
  await expect(row(app, "Deep note")).toBeVisible();
  await expect(navigation(app).getByRole("button", { name: /^deep\/a\/b/ })).toBeVisible();
  await choose(app, "Deep note");
  await expect(editor(app)).toHaveValue("deep body");
});

test("a stale second window cannot overwrite a newer save", async ({ app, session }) => {
  const note = `${libraryRoot}/XWindow.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: XWindow\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed body",
    );
  }, note);
  await session.host.evaluate(async () => {
    const leaf = app.workspace.openPopoutLeaf();
    await leaf.setViewState({ type: "fragments-view", active: true });
  });
  let other;
  for (let attempt = 0; attempt < 40 && !other; attempt++) {
    for (const candidate of session.context.pages()) {
      if (candidate === app) continue;
      if (
        await candidate
          .evaluate(() => !!document.querySelector(".fragments-app"))
          .catch(() => false)
      ) {
        other = candidate;
        break;
      }
    }
    if (!other) await app.waitForTimeout(250);
  }
  expect(other).toBeTruthy();
  try {
    await choose(app, "XWindow");
    await choose(other, "XWindow");
    // B drafts against the seed body first; A then saves a newer version. Only
    // this ordering leaves B with a genuinely stale baseline (a clean B would
    // refresh to A's text before typing and its save would be legitimate).
    await editor(other).fill("B TEXT OVERWRITES");
    await editor(app).fill("A TEXT WINS");
    await app.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => readNote(disk(session, "XWindow.md"))).toContain("A TEXT WINS");
    await other.waitForTimeout(1500);
    await expect.poll(() => readNote(disk(session, "XWindow.md"))).toContain("A TEXT WINS");
    await expect
      .poll(async () => {
        for (const page of [session.host, app, other]) {
          const text = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          if (text.includes("changed outside Fragments")) return true;
        }
        return false;
      })
      .toBe(true);
  } finally {
    await session.host.evaluate(async () => {
      const leaves = [];
      app.workspace.iterateAllLeaves((leaf) => {
        if (
          leaf.getContainer() !== app.workspace.rootSplit &&
          leaf.view?.getViewType?.() === "fragments-view"
        )
          leaves.push(leaf);
      });
      leaves.slice(1).forEach((leaf) => leaf.detach());
    });
  }
});

test("a title edit made just before a collection change is not lost", async ({ app, session }) => {
  await choose(app, "Playwright rename source");
  await title(app).fill("Renamed Before Move");
  await app.getByRole("combobox", { name: "Collection", exact: true }).selectOption("Examples");
  await expect(title(app)).toHaveValue("Renamed Before Move");
  await expect
    .poll(() => readNote(disk(session, "Examples/Renamed Before Move.md")))
    .toContain("Rename identity body.");
});

test("a dirty draft in another window survives a trash there", async ({ app, session }) => {
  const note = `${libraryRoot}/XTrashDraft.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: XTrashDraft\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed body",
    );
  }, note);
  await session.host.evaluate(async () => {
    const leaf = app.workspace.openPopoutLeaf();
    await leaf.setViewState({ type: "fragments-view", active: true });
  });
  let other;
  for (let attempt = 0; attempt < 40 && !other; attempt++) {
    for (const candidate of session.context.pages()) {
      if (candidate === app) continue;
      if (
        await candidate
          .evaluate(() => !!document.querySelector(".fragments-app"))
          .catch(() => false)
      ) {
        other = candidate;
        break;
      }
    }
    if (!other) await app.waitForTimeout(250);
  }
  expect(other).toBeTruthy();
  try {
    await choose(app, "XTrashDraft");
    await choose(other, "XTrashDraft");
    await editor(other).fill("B REGISTERED DRAFT");
    await expect(other.getByRole("button", { name: "Save", exact: true })).toBeVisible();
    await app.evaluate(() => {
      window.__fragmentsQaConfirm = window.confirm;
      window.confirm = () => true;
    });
    await app.getByRole("button", { name: "Move to trash", exact: true }).click();
    await expect
      .poll(async () => {
        for (const page of [app, other]) {
          const text = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          if (/unsaved draft of the deleted snippet .* was kept/i.test(text)) return true;
        }
        return false;
      })
      .toBe(true);
  } finally {
    await app.evaluate(() => {
      window.confirm = window.__fragmentsQaConfirm;
      delete window.__fragmentsQaConfirm;
    });
    await session.host.evaluate(async () => {
      const leaves = [];
      app.workspace.iterateAllLeaves((leaf) => {
        if (
          leaf.getContainer() !== app.workspace.rootSplit &&
          leaf.view?.getViewType?.() === "fragments-view"
        )
          leaves.push(leaf);
      });
      leaves.slice(1).forEach((leaf) => leaf.detach());
    });
  }
});

test("a note ending at the frontmatter fence keeps a separator and a clean body", async ({
  app,
  session,
}) => {
  const note = `${libraryRoot}/MatterNoNL.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Custom Matter Title\ntags: [alpha]\nstarred: true\nlanguage: plaintext\n---",
    );
  }, note);
  await choose(app, "Custom Matter Title");
  await editor(app).fill("new body after no-newline frontmatter");
  await expect.poll(() => readNote(disk(session, "MatterNoNL.md"))).not.toContain("---new body");
  await expect
    .poll(() => readNote(disk(session, "MatterNoNL.md")))
    .toContain("---\nnew body after no-newline frontmatter");
  await session.host.evaluate(async () => {
    await app.plugins.disablePlugin("fragments");
    await app.plugins.enablePlugin("fragments");
  });
  const reopened = await session.openFragments();
  await reopened
    .getByRole("textbox", { name: "Search snippets", exact: true })
    .fill("Custom Matter Title");
  await expect(row(reopened, "Custom Matter Title")).toBeVisible();
  await row(reopened, "Custom Matter Title").click();
  await expect(editor(reopened)).toHaveValue("new body after no-newline frontmatter");
});

test("creating a snippet inside a selected collection lands in that collection", async ({
  app,
  session,
}) => {
  await navigation(app)
    .getByRole("button", { name: /^Examples/ })
    .click();
  await app
    .getByRole("complementary")
    .getByRole("button", { name: "New snippet", exact: true })
    .click();
  await expect(title(app)).toBeFocused();
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getAbstractFileByPath(`${root}/Examples/Untitled snippet.md`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
});

test("moving the open file between folders externally keeps the draft", async ({
  app,
  session,
}) => {
  const note = `${libraryRoot}/MoveExternal.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: MoveExternal\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed move body",
    );
  }, note);
  await choose(app, "MoveExternal");
  await editor(app).fill("MOVE DRAFT CONTENT");
  await expect(app.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await session.host.evaluate(
    async ({ path, next }) => {
      const file = app.vault.getFileByPath(path);
      await app.fileManager.renameFile(file, next);
    },
    { path: note, next: `${libraryRoot}/Examples/MoveExternal.md` },
  );
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
    "title",
    `${libraryRoot}/Examples/MoveExternal.md`,
  );
  await expect(editor(app)).toHaveValue("MOVE DRAFT CONTENT");
  await expect
    .poll(() => readNote(disk(session, "Examples/MoveExternal.md")))
    .toContain("MOVE DRAFT CONTENT");
});

test("the global search combobox opens the top match on Enter", async ({ app, session }) => {
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Global Entry QA\ntags: [globalqa]\nstarred: false\nlanguage: plaintext\n---\n\nglobal body",
    );
  }, `${libraryRoot}/Global Entry QA.md`);
  const global = app.getByRole("combobox", {
    name: "Search all snippets by title or tag",
    exact: true,
  });
  // "/" outside a text field opens the header search without typing itself.
  await app.locator('.fragments-result[tabindex="0"]').focus();
  await app.keyboard.press("/");
  await expect(global).toBeFocused();
  await expect(global).toHaveValue("");
  await global.fill("Global Entry QA");
  await global.press("Enter");
  await expect.poll(() => title(app).inputValue()).toBe("Global Entry QA");
});

test("renaming a note to an existing collection name keeps both", async ({ app, session }) => {
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Folder Name QA\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nfolder name body",
    );
  }, `${libraryRoot}/Folder Name QA.md`);
  await choose(app, "Folder Name QA");
  await title(app).fill("Examples");
  await title(app).press("Enter");
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getFileByPath(`${root}/Examples.md`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getAbstractFileByPath(`${root}/Examples`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
});

test("renaming to a title used in another collection gets a unique title", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    const mk = async (path, title) =>
      app.vault.create(
        path,
        `---\ntitle: ${JSON.stringify(title)}\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\n${title} body`,
      );
    await mk(`${root}/UniqueRoot.md`, "Unique Root");
    await mk(`${root}/Examples/UniqueTaken.md`, "Unique Taken");
  }, libraryRoot);
  await choose(app, "Unique Root");
  await title(app).fill("Unique Taken");
  await title(app).press("Enter");
  await expect(title(app)).toHaveValue("Unique Taken (1)");
  await expect
    .poll(() => readNote(disk(session, "Examples/UniqueTaken.md")))
    .toContain("Unique Taken body");
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getFileByPath(`${root}/Unique Taken (1).md`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
});

test("renaming the library folder externally keeps the library and setting", async ({
  app,
  session,
}) => {
  await choose(app, "Playwright desk");
  try {
    await session.host.evaluate(async (root) => {
      const folder = app.vault.getAbstractFileByPath(root);
      await app.fileManager.renameFile(folder, `${root}Renamed`);
    }, libraryRoot);
    await expect
      .poll(() => session.host.evaluate(() => app.plugins.plugins.fragments.settings.folder))
      .toBe(`${libraryRoot}Renamed`);
    await expect
      .poll(() =>
        session.host.evaluate(
          (root) => app.vault.getFileByPath(`${root}Renamed/Examples/Desk.md`) !== null,
          libraryRoot,
        ),
      )
      .toBe(true);
  } finally {
    await session.host.evaluate(async (root) => {
      const folder = app.vault.getAbstractFileByPath(`${root}Renamed`);
      if (folder) await app.fileManager.renameFile(folder, root);
    }, libraryRoot);
  }
});

test("trashing a note inside a collection updates its count", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    await app.vault.create(
      `${root}/Examples/Counted.md`,
      "---\ntitle: Counted\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\ncounted body",
    );
  }, libraryRoot);
  const examples = () => navigation(app).getByRole("button", { name: /^Examples/ });
  await expect(examples()).toContainText("2");
  await choose(app, "Counted");
  await app.evaluate(() => {
    window.__fragmentsQaConfirm = window.confirm;
    window.confirm = () => true;
  });
  try {
    await app.getByRole("button", { name: "Move to trash", exact: true }).click();
    await expect(examples()).toContainText("1");
  } finally {
    await app.evaluate(() => {
      window.confirm = window.__fragmentsQaConfirm;
      delete window.__fragmentsQaConfirm;
    });
  }
});

test("external creates appear and sort mode survives a reload", async ({ app, session }) => {
  await session.host.evaluate(async (root) => {
    await app.vault.create(
      `${root}/External New.md`,
      "---\ntitle: External New\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nexternal new body",
    );
  }, libraryRoot);
  await expect(row(app, "External New")).toBeVisible();
  const sort = app.getByRole("button", { name: /^Sort: / });
  if ((await sort.textContent()).includes("Recent")) await sort.click();
  await expect(sort).toContainText("Name");
  await session.host.evaluate(async () => {
    await app.plugins.disablePlugin("fragments");
    await app.plugins.enablePlugin("fragments");
  });
  const reopened = await session.openFragments();
  await expect(reopened.getByRole("button", { name: /^Sort: / })).toContainText("Name");
});

test("an open preview refreshes on external edits", async ({ app, session }) => {
  const note = `${libraryRoot}/Preview Refresh.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Preview Refresh\ntags: []\nstarred: false\nlanguage: markdown\n---\n\noriginal **body**",
    );
  }, note);
  await choose(app, "Preview Refresh");
  await app.getByRole("button", { name: /^Preview snippet/ }).click();
  await expect(app.locator(".fragments-preview")).toContainText("original");
  await session.host.evaluate(async (path) => {
    const file = app.vault.getFileByPath(path);
    await app.vault.modify(
      file,
      "---\ntitle: Preview Refresh\ntags: []\nstarred: false\nlanguage: markdown\n---\n\nexternal **update**",
    );
  }, note);
  await expect(app.locator(".fragments-preview")).toContainText("external");
  await expect(app.locator(".fragments-preview strong")).toHaveText("update");
});

test("rapid plugin reloads flush a dirty draft", async ({ app, session }) => {
  const note = `${libraryRoot}/Reload Draft.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Reload Draft\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed",
    );
  }, note);
  await choose(app, "Reload Draft");
  await editor(app).fill("RELOAD DRAFT TEXT");
  await session.host.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      await app.plugins.disablePlugin("fragments");
      await app.plugins.enablePlugin("fragments");
    }
  });
  await expect
    .poll(() => readNote(disk(session, "Reload Draft.md")))
    .toContain("RELOAD DRAFT TEXT");
});

test("copying a fragment copies the unsaved draft", async ({ app, session }) => {
  const note = `${libraryRoot}/Copy Draft.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Copy Draft\ntags: []\nstarred: false\nlanguage: markdown\n---\n\npersisted copy body",
    );
  }, note);
  await choose(app, "Copy Draft");
  await app.evaluate(() => {
    window.__fragmentsQaClipboard = navigator.clipboard.writeText.bind(navigator.clipboard);
    window.__fragmentsQaCopied = null;
    navigator.clipboard.writeText = async (text) => {
      window.__fragmentsQaCopied = text;
      return window.__fragmentsQaClipboard(text).catch(() => undefined);
    };
  });
  try {
    await editor(app).fill("DRAFT COPY TEXT");
    await app.getByRole("button", { name: "Copy snippet", exact: true }).click();
    await expect.poll(() => app.evaluate(() => window.__fragmentsQaCopied)).toBe("DRAFT COPY TEXT");
  } finally {
    await app.evaluate(() => {
      navigator.clipboard.writeText = window.__fragmentsQaClipboard;
      delete window.__fragmentsQaClipboard;
      delete window.__fragmentsQaCopied;
    });
  }
});

test("scratchpad visibility survives a plugin reload", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  const hide = app.getByRole("button", { name: "Scratchpad", exact: true, pressed: true });
  if (await hide.count()) await hide.click();
  await expect(
    app.getByRole("button", { name: "Scratchpad", exact: true, pressed: false }),
  ).toBeVisible();
  await session.host.evaluate(async () => {
    await app.plugins.disablePlugin("fragments");
    await app.plugins.enablePlugin("fragments");
  });
  const reopened = await session.openFragments();
  await expect(
    reopened.getByRole("button", { name: "Scratchpad", exact: true, pressed: false }),
  ).toBeVisible();
});

test("copying in preview copies the persisted body", async ({ app, session }) => {
  const note = `${libraryRoot}/Preview Copy.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Preview Copy\ntags: []\nstarred: false\nlanguage: markdown\n---\n\npreview copy body",
    );
  }, note);
  await choose(app, "Preview Copy");
  await app.getByRole("button", { name: /^Preview snippet/ }).click();
  await app.evaluate(() => {
    window.__fragmentsQaClipboard = navigator.clipboard.writeText.bind(navigator.clipboard);
    window.__fragmentsQaCopied = null;
    navigator.clipboard.writeText = async (text) => {
      window.__fragmentsQaCopied = text;
      return window.__fragmentsQaClipboard(text).catch(() => undefined);
    };
  });
  try {
    await app.getByRole("button", { name: "Copy snippet", exact: true }).click();
    await expect
      .poll(() => app.evaluate(() => window.__fragmentsQaCopied))
      .toBe("preview copy body");
  } finally {
    await app.evaluate(() => {
      navigator.clipboard.writeText = window.__fragmentsQaClipboard;
      delete window.__fragmentsQaClipboard;
      delete window.__fragmentsQaCopied;
    });
  }
});

test("starring inside a collection updates the starred count", async ({ app }) => {
  await navigation(app)
    .getByRole("button", { name: /^Examples/ })
    .click();
  const starred = () => navigation(app).getByRole("button", { name: /^Starred/ });
  const before = Number((await starred().textContent()).replace(/\D/g, ""));
  await row(app, "Playwright desk").click();
  await app.getByRole("button", { name: "Star", exact: true, pressed: false }).click();
  await expect(starred()).toContainText(String(before + 1));
});

test("a filtered-out selection cannot be trashed", async ({ app }) => {
  await choose(app, "Playwright desk");
  await search(app).fill("zzz-hides-everything");
  await expect(app.getByRole("button", { name: "Move to trash", exact: true })).toHaveCount(0);
});

test("trashing a dirty note flushes the draft first", async ({ app, session }) => {
  const note = `${libraryRoot}/Trash Flush.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Trash Flush\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nold trash body",
    );
  }, note);
  await choose(app, "Trash Flush");
  await editor(app).fill("TRASH FLUSH DRAFT");
  await expect(app.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await session.host.evaluate(() => {
    window.__fragmentsQaTrashOriginal = app.fileManager.trashFile;
    window.__fragmentsQaTrashCapture = null;
    app.fileManager.trashFile = async function (file, ...rest) {
      window.__fragmentsQaTrashCapture = await app.vault.cachedRead(file).catch(() => "");
      return window.__fragmentsQaTrashOriginal.call(app.fileManager, file, ...rest);
    };
  });
  await app.evaluate(() => {
    window.__fragmentsQaConfirm = window.confirm;
    window.confirm = () => true;
  });
  try {
    await app.getByRole("button", { name: "Move to trash", exact: true }).click();
    await expect
      .poll(() => session.host.evaluate(() => window.__fragmentsQaTrashCapture ?? ""))
      .toContain("TRASH FLUSH DRAFT");
    await expect
      .poll(() =>
        session.host.evaluate((path) => app.vault.getAbstractFileByPath(path) === null, note),
      )
      .toBe(true);
  } finally {
    await app.evaluate(() => {
      window.confirm = window.__fragmentsQaConfirm;
      delete window.__fragmentsQaConfirm;
    });
    await session.host.evaluate(() => {
      if (window.__fragmentsQaTrashOriginal) {
        app.fileManager.trashFile = window.__fragmentsQaTrashOriginal;
        delete window.__fragmentsQaTrashOriginal;
        delete window.__fragmentsQaTrashCapture;
      }
    });
  }
});

test("rapid star toggles settle on a consistent state", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  const star = app.getByRole("button", { name: "Star", exact: true });
  const before = await star.getAttribute("aria-pressed");
  for (let index = 0; index < 6; index++) await star.click({ force: true }).catch(() => {});
  await expect.poll(() => star.getAttribute("aria-pressed")).toBe(before);
  await expect.poll(() => readNote(disk(session, "Examples/Desk.md"))).toContain("starred: false");
});

test("creating a collection with the button creates the folder", async ({ app, session }) => {
  await app.getByRole("button", { name: "New collection", exact: true }).click();
  const dialog = app.getByRole("dialog", { name: "New collection", exact: true });
  await dialog.getByRole("textbox", { name: "Collection name", exact: true }).fill("Button Only");
  await dialog.getByRole("button", { name: "Create collection", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getAbstractFileByPath(`${root}/Button Only`) !== null,
        libraryRoot,
      ),
    )
    .toBe(true);
});

test("editing a note moves it to the top of Recent", async ({ app }) => {
  const sort = app.getByRole("button", { name: /^Sort: / });
  if ((await sort.textContent()).includes("Name")) await sort.click();
  await expect(sort).toContainText("Recent");
  await choose(app, "Playwright conflict");
  await editor(app).fill("recent bump body");
  await expect(app.locator(".fragments-save-status")).toHaveText(/^Saved · /);
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await expect(app.locator(".fragments-result").first()).toContainText("Playwright conflict");
});

test("unstarring inside the starred filter updates the count", async ({ app }) => {
  await choose(app, "Playwright desk");
  await app.getByRole("button", { name: "Star", exact: true, pressed: false }).click();
  await expect(app.getByRole("button", { name: "Star", exact: true, pressed: true })).toBeVisible();
  await navigation(app)
    .getByRole("button", { name: /^Starred/ })
    .click();
  await expect(row(app, "Playwright desk")).toBeVisible();
  const starred = () => navigation(app).getByRole("button", { name: /^Starred/ });
  const before = Number((await starred().textContent()).replace(/\D/g, ""));
  await row(app, "Playwright desk").click();
  await app.getByRole("button", { name: "Star", exact: true, pressed: true }).click();
  await expect(starred()).toContainText(String(before - 1));
  await expect(row(app, "Playwright desk")).toHaveCount(0);
});

test("tags dedupe case-insensitively on commit", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  const tags = app.getByRole("textbox", { name: "Edit tags", exact: true });
  if ((await tags.count()) === 0)
    await app.getByRole("button", { name: "+ tag", exact: true }).click();
  await tags.fill("qa, qa, QA, qa");
  await tags.press("Enter");
  await expect.poll(() => readNote(disk(session, "Examples/Desk.md"))).toContain("  - qa");
  await expect.poll(() => readNote(disk(session, "Examples/Desk.md"))).not.toContain("  - QA");
});

test("case-only rename keeps a single file", async ({ app, session }) => {
  await choose(app, "Playwright rename source");
  await title(app).fill("playwright rename source");
  await title(app).press("Enter");
  await expect(title(app)).toHaveValue("playwright rename source");
  await expect
    .poll(() =>
      session.host.evaluate(
        (root) => app.vault.getFiles().filter((file) => /rename source/i.test(file.path)).length,
        libraryRoot,
      ),
    )
    .toBe(1);
});

test("changing collection in preview keeps the preview", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  await app.getByRole("button", { name: /^Preview snippet/ }).click();
  await expect(app.locator(".fragments-preview")).toContainText("saffron telescope");
  await app.getByRole("combobox", { name: "Collection", exact: true }).selectOption("Other");
  await expect(app.locator(".fragments-preview")).toContainText("saffron telescope");
  await expect.poll(() => readNote(disk(session, "Other/Desk.md"))).toContain("saffron telescope");
});

test("changing the sidebar filter resets the list scroll", async ({ app, session }) => {
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await session.host.evaluate(async (root) => {
    for (let index = 0; index < 60; index++) {
      await app.vault.create(
        `${root}/Scroll ${index}.md`,
        `---\ntitle: Scroll ${index}\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nscroll body ${index}`,
      );
    }
  }, libraryRoot);
  const list = app.locator(".fragments-results");
  await expect
    .poll(() => list.evaluate((element) => element.scrollHeight > element.clientHeight))
    .toBe(true);
  await list.evaluate((element) => {
    element.scrollTop = 1200;
  });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await navigation(app)
    .getByRole("button", { name: /^Starred/ })
    .click();
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(0);
});

test("the list tag chip filters the fragment list", async ({ app }) => {
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  const chip = app
    .getByRole("region", { name: "Snippet list" })
    .getByRole("button", { name: /^#qa-desk/ })
    .first();
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(row(app, "Playwright desk")).toBeVisible();
  await expect(
    app.getByRole("listbox", { name: "Snippets", exact: true }).getByRole("option"),
  ).toHaveCount(1);
});

test("rapid sort toggles stay consistent", async ({ app }) => {
  const sort = app.getByRole("button", { name: /^Sort: / });
  const start = (await sort.textContent()).includes("Recent") ? "Recent" : "Name";
  const other = start === "Recent" ? "Name" : "Recent";
  for (let index = 0; index < 5; index++) {
    await sort.click();
    await expect(sort).toContainText(index % 2 === 0 ? other : start);
  }
});

test("starring in preview keeps the preview open", async ({ app }) => {
  await choose(app, "Playwright desk");
  await app.getByRole("button", { name: /^Preview snippet/ }).click();
  await expect(app.locator(".fragments-preview")).toBeVisible();
  await app.getByRole("button", { name: "Star", exact: true, pressed: false }).click();
  await expect(app.locator(".fragments-preview")).toBeVisible();
  await expect(app.getByRole("button", { name: "Star", exact: true, pressed: true })).toBeVisible();
});

test("body text that looks like frontmatter stays in the body", async ({ app, session }) => {
  const note = `${libraryRoot}/Body Inject.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Body Inject\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed body",
    );
  }, note);
  await choose(app, "Body Inject");
  const injected = "---\ntitle: Fake Title\ntags: [fake]\n---\n\ninjected body";
  await editor(app).fill(injected);
  await expect
    .poll(() => readNote(disk(session, "Body Inject.md")))
    .toContain("---\ntitle: Fake Title");
  await session.host.evaluate(async () => {
    await app.plugins.disablePlugin("fragments");
    await app.plugins.enablePlugin("fragments");
  });
  const reopened = await session.openFragments();
  await choose(reopened, "Body Inject");
  await expect(title(reopened)).toHaveValue("Body Inject");
  await expect(editor(reopened)).toHaveValue(injected);
});

test("rapid external edits keep the local draft and the external file", async ({
  app,
  session,
}) => {
  const note = `${libraryRoot}/Rapid Conflict.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: Rapid Conflict\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nseed conflict",
    );
  }, note);
  await choose(app, "Rapid Conflict");
  await editor(app).fill("LOCAL DRAFT");
  await session.host.evaluate(async (path) => {
    const file = app.vault.getFileByPath(path);
    await app.vault.modify(
      file,
      "---\ntitle: Rapid Conflict\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nexternal one",
    );
    await app.vault.modify(
      file,
      "---\ntitle: Rapid Conflict\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nexternal two",
    );
  }, note);
  await app.getByRole("textbox", { name: "Snippet title", exact: true }).press("ControlOrMeta+s");
  await expect.poll(() => readNote(disk(session, "Rapid Conflict.md"))).toContain("external two");
  await expect(editor(app)).toHaveValue("LOCAL DRAFT");
  await expect
    .poll(async () => {
      for (const page of [app, session.host]) {
        const text = await page
          .locator("body")
          .innerText()
          .catch(() => "");
        if (text.includes("changed outside Fragments")) return true;
      }
      return false;
    })
    .toBe(true);
});

test("renaming under an active filter updates the filtered list", async ({ app }) => {
  await choose(app, "Playwright rename source");
  await search(app).fill("Playwright rename");
  await expect(row(app, "Playwright rename source")).toBeVisible();
  await title(app).fill("Playwright rename renamed");
  await title(app).press("Enter");
  await expect(row(app, "Playwright rename renamed")).toBeVisible();
  await title(app).fill("Totally Different");
  await title(app).press("Enter");
  await expect(row(app, "Totally Different")).toHaveCount(0);
});

test("the list search matches tag queries", async ({ app }) => {
  await navigation(app)
    .getByRole("button", { name: /^All snippets/ })
    .click();
  await search(app).fill("#qa-desk");
  await expect(row(app, "Playwright desk")).toBeVisible();
  await expect(
    app.getByRole("listbox", { name: "Snippets", exact: true }).getByRole("option"),
  ).toHaveCount(1);
});

async function openSecondWindow(session, page) {
  await session.host.evaluate(async () => {
    const leaf = app.workspace.openPopoutLeaf();
    await leaf.setViewState({ type: "fragments-view", active: true });
  });
  for (let attempt = 0; attempt < 40; attempt++) {
    for (const candidate of session.context.pages()) {
      if (candidate === page) continue;
      if (
        await candidate
          .evaluate(() => !!document.querySelector(".fragments-app"))
          .catch(() => false)
      )
        return candidate;
    }
    await page.waitForTimeout(250);
  }
  return undefined;
}

async function closeExtraWindows(session, keep) {
  await session.context.pages().forEach(async () => {});
  await session.host.evaluate(async () => {
    const leaves = [];
    app.workspace.iterateAllLeaves((leaf) => {
      if (
        leaf.getContainer() !== app.workspace.rootSplit &&
        leaf.view?.getViewType?.() === "fragments-view"
      )
        leaves.push(leaf);
    });
    leaves.slice(1).forEach((leaf) => leaf.detach());
  });
}

test("metadata changes merge across two windows", async ({ app, session }) => {
  const note = `${libraryRoot}/XMeta Merge.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(
      path,
      "---\ntitle: XMeta Merge\ntags: []\nstarred: false\nlanguage: plaintext\n---\n\nxmeta body",
    );
  }, note);
  const other = await openSecondWindow(session, app);
  expect(other).toBeTruthy();
  try {
    await choose(app, "XMeta Merge");
    await choose(other, "XMeta Merge");
    await app.getByRole("button", { name: "Star", exact: true, pressed: false }).click();
    await expect(
      app.getByRole("button", { name: "Star", exact: true, pressed: true }),
    ).toBeVisible();
    const tags = other.getByRole("textbox", { name: "Edit tags", exact: true });
    if ((await tags.count()) === 0)
      await other.getByRole("button", { name: "+ tag", exact: true }).click();
    await tags.fill("merged");
    await tags.press("Enter");
    await expect.poll(() => readNote(disk(session, "XMeta Merge.md"))).toContain("starred: true");
    await expect.poll(() => readNote(disk(session, "XMeta Merge.md"))).toContain("merged");
  } finally {
    await closeExtraWindows(session, app);
  }
});

test("a collection created in one window appears in the other", async ({ app, session }) => {
  const other = await openSecondWindow(session, app);
  expect(other).toBeTruthy();
  try {
    await other.getByRole("button", { name: "New collection", exact: true }).click();
    const dialog = other.getByRole("dialog", { name: "New collection", exact: true });
    await dialog.getByRole("textbox", { name: "Collection name", exact: true }).fill("Cross Coll");
    await dialog.getByRole("textbox", { name: "Collection name", exact: true }).press("Enter");
    await expect(navigation(app).getByRole("button", { name: /^Cross Coll/ })).toBeVisible();
  } finally {
    await closeExtraWindows(session, app);
  }
});

// The draft must survive whether the rename lands before, during or after the
// autosave, so the assertions hold for every interleaving.
test("renaming a collection folder while dirty keeps the draft", async ({ app, session }) => {
  await choose(app, "Playwright desk");
  await editor(app).fill("UNSAVED FOLDER DRAFT");
  await expect(app.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  try {
    await session.host.evaluate(async (root) => {
      const folder = app.vault.getAbstractFileByPath(`${root}/Examples`);
      await app.fileManager.renameFile(folder, `${root}/Examples Renamed`);
    }, libraryRoot);
    await expect
      .poll(() => readNote(disk(session, "Examples Renamed/Desk.md")))
      .toContain("UNSAVED FOLDER DRAFT");
    await expect(editor(app)).toHaveValue("UNSAVED FOLDER DRAFT");
    await expect(title(app)).toHaveValue("Playwright desk");
    await expect(app.getByRole("button", { name: "Copy draft", exact: true })).toHaveCount(0);
    await expect(app.getByText("Snippet is no longer available.")).toHaveCount(0);
  } finally {
    await session.host.evaluate(async (root) => {
      const folder = app.vault.getAbstractFileByPath(`${root}/Examples Renamed`);
      if (folder) await app.fileManager.renameFile(folder, `${root}/Examples`);
    }, libraryRoot);
  }
});

test("renaming on blur commits the title", async ({ app }) => {
  await choose(app, "Playwright rename source");
  await title(app).fill("Blur Committed");
  await editor(app).click();
  await expect.poll(() => title(app).inputValue()).toBe("Blur Committed");
  await expect(row(app, "Blur Committed")).toBeVisible();
});

test("notes without frontmatter are indexed and saved as body text", async ({ app, session }) => {
  const note = `${libraryRoot}/No Matter.md`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(path, "hello no frontmatter");
  }, note);
  await expect
    .poll(() =>
      session.host.evaluate(
        () =>
          app.plugins.plugins.fragments.library
            .entries()
            .filter((entry) => (entry.title ?? "").includes("No Matter")).length,
      ),
    )
    .toBeGreaterThan(0);
  await choose(app, "No Matter");
  await expect(title(app)).toHaveValue("No Matter");
  await editor(app).fill("hello no frontmatter edited");
  await expect
    .poll(() => readNote(disk(session, "No Matter.md")))
    .toBe("hello no frontmatter edited");
});

// Known defects found by exploratory testing on 2026-11-15. Enable each test
// together with its fix so the regression stays pinned.
test("save-conflict feedback is visible in the Fragments window", async ({ app, session }) => {
  await choose(app, "Playwright conflict");
  const path = `${libraryRoot}/Conflict.md`;
  await editor(app).fill("Local draft while the file changes outside.");
  await session.host.evaluate(async (path) => {
    await app.vault.modify(
      app.vault.getAbstractFileByPath(path),
      "---\ntitle: Playwright conflict\ntags: [qa-conflict]\nlanguage: markdown\n---\n\nExternal wins.\n",
    );
  }, path);
  await title(app).press("ControlOrMeta+s");
  await expect(app.getByRole("alert").or(app.locator(".notice")).first()).toContainText(
    "changed outside Fragments",
  );
});

test("an over-long title reports failure and keeps the persisted title", async ({ app }) => {
  await app.getByRole("button", { name: "New snippet", exact: true }).click();
  await title(app).fill("L".repeat(300));
  await editor(app).click();
  await expect(app.getByRole("alert").or(app.locator(".notice")).first()).toBeVisible();
  await expect(title(app)).not.toHaveValue("L".repeat(300));
});

test("clearing the title reports Saved only beside the persisted title", async ({
  app,
  session,
}) => {
  await choose(app, "Playwright desk");
  await title(app).fill("");
  await editor(app).click();
  await expect(app.getByRole("alert").first()).toContainText("Enter a title.");
  // The refused title is not persisted: the field shows the saved title again,
  // and only then does the footer report "Saved". An unpersisted title is never
  // shown beside "Saved".
  await expect
    .poll(() =>
      app.evaluate(() => [
        document.querySelector("input.fragments-title-input")?.value,
        /^Saved/.test(document.querySelector(".fragments-save-status")?.textContent ?? ""),
      ]),
    )
    .toEqual(["Playwright desk", true]);
  await expect
    .poll(() => readNote(disk(session, "Examples/Desk.md")))
    .toContain('title: "Playwright desk"');
});

test("an over-long collection name reports failure in the dialog", async ({ app }) => {
  await app.getByRole("button", { name: "New collection", exact: true }).click();
  const dialog = app.getByRole("dialog", { name: "New collection", exact: true });
  const name = dialog.getByRole("textbox", { name: "Collection name", exact: true });
  await name.fill("C".repeat(300));
  await name.press("Enter");
  await expect(dialog.getByRole("alert").or(dialog.locator(".notice")).first()).toBeVisible();
});

test("the advertised Ctrl+K shortcut opens the command palette", async ({ app }) => {
  await app.getByRole("textbox", { name: "Snippet title", exact: true }).click();
  await app.keyboard.press("Control+k");
  await expect(app.getByRole("dialog", { name: "Command palette", exact: true })).toBeVisible();
});

test("a cut-off list search placeholder ends in an ellipsis while the field has focus", async ({
  app,
  session,
}) => {
  const long = "A collection name long enough to overflow the list search";
  await session.host.evaluate(async (path) => {
    await app.vault.createFolder(path);
  }, `${libraryRoot}/${long}`);
  await navigation(app)
    .getByRole("button", { name: new RegExp(`^${long}`) })
    .click();
  await search(app).click();
  await expect(search(app)).toBeFocused();
  await expect(search(app)).toHaveAttribute("placeholder", `Search in ${long}…`);
  // Chromium clips a focused field's own placeholder; the copy shown in its
  // place keeps the ellipsis.
  const shown = app.locator(".fragments-search-placeholder");
  await expect(shown).toBeVisible();
  await expect(shown).toHaveText(`Search in ${long}…`);
  await expect(shown).toHaveCSS("text-overflow", "ellipsis");
  expect(await shown.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(
    await search(app).evaluate((element) => getComputedStyle(element, "::placeholder").color),
  ).toBe("rgba(0, 0, 0, 0)");
  // Typed text replaces it and still scrolls to the caret.
  await app.keyboard.type("a query longer than the field can show at once, ending here");
  await expect(shown).toBeHidden();
  expect(await search(app).evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await app.keyboard.press("Control+a");
  await app.keyboard.press("Backspace");
  await expect(shown).toBeVisible();
  await expect(search(app)).toBeFocused();
});

test("a collection deleted outside Fragments hands the scope to its parent, then to All snippets", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    await app.vault.createFolder(`${root}/Examples/Nested`);
    await app.vault.create(
      `${root}/Examples/Nested/Nested note.md`,
      '---\ntitle: "Playwright nested note"\n---\n\nnested body\n',
    );
  }, libraryRoot);
  const nested = navigation(app).locator('button[data-collection="Examples/Nested"]');
  await nested.click();
  await expect(nested).toHaveAttribute("aria-current", "page");
  await expect(nested).toBeFocused();
  const remove = (path) =>
    session.host.evaluate(async (path) => {
      const folder = app.vault.getAbstractFileByPath(path);
      if (folder) await app.vault.delete(folder, true);
    }, path);
  // The nearest surviving parent takes over, and focus stays in the navigation
  // on its row instead of falling to the document body.
  await remove(`${libraryRoot}/Examples/Nested`);
  const examples = navigation(app).locator('button[data-collection="Examples"]');
  await expect(examples).toHaveAttribute("aria-current", "page");
  await expect(search(app)).toHaveAttribute("placeholder", "Search in Examples…");
  await expect(row(app, "Playwright desk")).toBeVisible();
  await expect(examples).toBeFocused();
  // With no parent left, the list shows All snippets.
  await remove(`${libraryRoot}/Examples`);
  const all = navigation(app).getByRole("button", { name: /^All snippets/ });
  await expect(all).toHaveAttribute("aria-current", "page");
  await expect(search(app)).toHaveAttribute("placeholder", "Search all snippets…");
  await expect(all).toBeFocused();
  // Focus held elsewhere stays put when the scope falls back.
  const other = navigation(app).locator('button[data-collection="Other"]');
  await other.click();
  await search(app).click();
  await remove(`${libraryRoot}/Other`);
  await expect(all).toHaveAttribute("aria-current", "page");
  await expect(search(app)).toBeFocused();
});

test("a collection renamed outside Fragments keeps the scope under its new name", async ({
  app,
  session,
}) => {
  const examples = navigation(app).locator('button[data-collection="Examples"]');
  await examples.click();
  await expect(examples).toBeFocused();
  await session.host.evaluate(async (root) => {
    const folder = app.vault.getAbstractFileByPath(`${root}/Examples`);
    await app.fileManager.renameFile(folder, `${root}/Examples renamed`);
  }, libraryRoot);
  const renamed = navigation(app).locator('button[data-collection="Examples renamed"]');
  await expect(renamed).toHaveAttribute("aria-current", "page");
  await expect(search(app)).toHaveAttribute("placeholder", "Search in Examples renamed…");
  await expect(row(app, "Playwright desk")).toBeVisible();
  await expect(renamed).toBeFocused();
});

test("renaming the open note or a folder above it keeps the note open and focus in its text", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    await app.vault.createFolder(`${root}/Outer/Inner`);
    await app.vault.create(
      `${root}/Outer/Inner/Moving.md`,
      '---\ntitle: "Playwright moving"\n---\n\nstart',
    );
  }, libraryRoot);
  await choose(app, "Playwright moving");
  await editor(app).click();
  await app.keyboard.press("Control+End");
  const rename = (from, to) =>
    session.host.evaluate(
      async ([from, to]) => {
        await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
      },
      [`${libraryRoot}/${from}`, `${libraryRoot}/${to}`],
    );
  // Keys typed while each rename lands stay in the same note, and the text
  // keeps focus: none of these moves is a removal.
  const steps = [
    ["Outer/Inner", "Outer/Inner renamed", "Outer/Inner renamed/Moving.md"],
    ["Outer", "Outer renamed", "Outer renamed/Inner renamed/Moving.md"],
    ["Outer renamed/Inner renamed/Moving.md", "Moved.md", "Moved.md"],
  ];
  let expected = "start";
  for (const [index, [from, to, path]] of steps.entries()) {
    const typed = ` step${index}`;
    await Promise.all([app.keyboard.type(typed, { delay: 15 }), rename(from, to)]);
    expected += typed;
    await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
      "title",
      `${libraryRoot}/${path}`,
    );
    await expect(editor(app)).toBeFocused();
    await expect(editor(app)).toHaveValue(expected);
    await expect(title(app)).toHaveValue("Playwright moving");
    await expect.poll(() => readNote(disk(session, path))).toMatch(new RegExp(`${expected}$`));
  }
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toHaveCount(0);
});

test("renaming the open note or a folder above it keeps focus on its row or in its tag field", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    await app.vault.createFolder(`${root}/Shelf/Box`);
    await app.vault.create(
      `${root}/Shelf/Box/Kept.md`,
      '---\ntitle: "Playwright kept row"\ntags: [alpha]\n---\n\nbody',
    );
    await app.vault.create(
      `${root}/Shelf/Box/Beside.md`,
      '---\ntitle: "Playwright beside row"\n---\n\nbeside',
    );
  }, libraryRoot);
  const rename = (from, to) =>
    session.host.evaluate(
      async ([from, to]) => {
        await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
      },
      [`${libraryRoot}/${from}`, `${libraryRoot}/${to}`],
    );
  // The scope follows the moved folder, so the list empties on the way.
  await navigation(app).locator('button[data-collection="Shelf/Box"]').click();
  const kept = row(app, "Playwright kept row");
  await kept.click();
  await expect(kept).toHaveAttribute("aria-selected", "true");
  await expect(kept).toBeFocused();
  const rowSteps = [
    ["Shelf/Box/Kept.md", "Shelf/Box/Kept 2.md"],
    ["Shelf/Box", "Shelf/Box 2"],
    ["Shelf", "Shelf 2"],
  ];
  for (const [from, to] of rowSteps) {
    await rename(from, to);
    await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
      "title",
      new RegExp(`/${to.split("/").at(-1)}(/|$)`),
    );
    await expect(kept).toBeFocused();
  }
  // An open tag field keeps its unsaved text and focus; nothing is committed
  // until Enter, which writes to the note's new path.
  await app.locator(".fragments-tags").getByRole("button", { name: "+ tag" }).click();
  const field = app.locator("input.fragments-tag-input");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("alpha, ");
  await app.keyboard.type("zz");
  const note = "Shelf 2/Box 2/Kept 2.md";
  for (const [from, to, path] of [
    [note, "Shelf 2/Box 2/Kept 3.md", "Shelf 2/Box 2/Kept 3.md"],
    ["Shelf 2/Box 2", "Shelf 2/Box 3", "Shelf 2/Box 3/Kept 3.md"],
  ]) {
    await rename(from, to);
    await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
      "title",
      `${libraryRoot}/${path}`,
    );
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("alpha, zz");
    await expect.poll(() => readNote(disk(session, path))).toContain("body");
    expect(await readNote(disk(session, path))).not.toContain("zz");
  }
  await app.keyboard.press("Enter");
  await expect
    .poll(() => readNote(disk(session, "Shelf 2/Box 3/Kept 3.md")))
    .toMatch(/tags:\n {2}- alpha\n {2}- zz/);
});

test("moving the open note out of the listed collection hands focus from its row to the list search", async ({
  app,
  session,
}) => {
  await session.host.evaluate(async (root) => {
    await app.vault.createFolder(`${root}/Leaving`);
    await app.vault.createFolder(`${root}/Elsewhere`);
    await app.vault.create(
      `${root}/Leaving/Leaver.md`,
      '---\ntitle: "Playwright leaver"\n---\n\nleaver body',
    );
    await app.vault.create(
      `${root}/Leaving/Stayer.md`,
      '---\ntitle: "Playwright stayer"\n---\n\nstayer body',
    );
  }, libraryRoot);
  const leaving = navigation(app).locator('button[data-collection="Leaving"]');
  await leaving.click();
  const leaver = row(app, "Playwright leaver");
  await leaver.click();
  await expect(leaver).toHaveAttribute("aria-selected", "true");
  await expect(leaver).toBeFocused();
  await session.host.evaluate(async (root) => {
    await app.fileManager.renameFile(
      app.vault.getAbstractFileByPath(`${root}/Leaving/Leaver.md`),
      `${root}/Elsewhere/Leaver.md`,
    );
  }, libraryRoot);
  // The row is gone from this list for good: focus lands on the search, the
  // note stays open at its new path, and the scope stays put.
  await expect(search(app)).toBeFocused();
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
    "title",
    `${libraryRoot}/Elsewhere/Leaver.md`,
  );
  await expect(title(app)).toHaveValue("Playwright leaver");
  await expect(leaving).toHaveAttribute("aria-current", "page");
  await expect(row(app, "Playwright stayer")).toBeVisible();
  await expect(leaver).toHaveCount(0);
});

test("a note at a renamed note's old path shows and saves its own content", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await session.host.evaluate(
    async ([a, b]) => {
      await app.vault.create(a, '---\ntitle: "Playwright first"\n---\n\nfirst body');
      await app.vault.create(b, '---\ntitle: "Playwright second"\n---\n\nsecond body');
    },
    [at("First.md"), at("Second.md")],
  );
  await choose(app, "Playwright first");
  const rename = (from, to) =>
    session.host.evaluate(
      async ([from, to]) => {
        await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
      },
      [at(from), at(to)],
    );
  await rename("First.md", "First moved.md");
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
    "title",
    at("First moved.md"),
  );
  // A note created at the old path is its own note, not a way into the moved one.
  await session.host.evaluate(async (path) => {
    await app.vault.create(path, '---\ntitle: "Playwright newcomer"\n---\n\nnewcomer body');
  }, at("First.md"));
  await choose(app, "Playwright newcomer");
  await expect(editor(app)).toHaveValue("newcomer body");
  await editor(app).press("End");
  await app.keyboard.type(" typed");
  await expect.poll(() => readNote(disk(session, "First.md"))).toMatch(/newcomer body typed$/);
  // So is a note renamed onto a path that another note left.
  await rename("Second.md", "Second moved.md");
  await rename("First.md", "Second.md");
  await choose(app, "Playwright newcomer");
  await expect(editor(app)).toHaveValue("newcomer body typed");
  await choose(app, "Playwright first");
  await expect(editor(app)).toHaveValue("first body");
  await editor(app).press("End");
  await app.keyboard.type(" kept");
  await expect.poll(() => readNote(disk(session, "First moved.md"))).toMatch(/first body kept$/);
  expect(await readNote(disk(session, "Second.md"))).toMatch(/newcomer body typed$/);
  expect(await readNote(disk(session, "Second moved.md"))).toMatch(/second body$/);
});

test("renaming the open note onto a kept draft's path returns that draft as a conflict", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await session.host.evaluate(
    async ([kept, other]) => {
      await app.vault.create(kept, '---\ntitle: "Playwright kept"\n---\n\nkept body');
      await app.vault.create(other, '---\ntitle: "Playwright other"\n---\n\nother body');
    },
    [at("Kept.md"), at("Other.md")],
  );
  await choose(app, "Playwright kept");
  await editor(app).press("End");
  await app.keyboard.type(" keepme");
  await session.host.evaluate(async (path) => {
    await app.vault.delete(app.vault.getAbstractFileByPath(path));
  }, at("Kept.md"));
  await expect(app.getByText(/unsaved draft of the deleted snippet .* was kept/i)).toBeVisible();
  await choose(app, "Playwright other");
  // An external rename onto the kept draft's path re-creates that note: the
  // draft returns as a conflict instead of the file opening silently.
  await session.host.evaluate(
    async ([from, to]) => {
      await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
    },
    [at("Other.md"), at("Kept.md")],
  );
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  await expect(editor(app)).toHaveValue("kept body keepme");
  await expect(app.getByText(/unsaved draft of the deleted snippet/i)).toHaveCount(0);
  expect(await readNote(disk(session, "Kept.md"))).toMatch(/other body$/);
});

test("a conflicted draft follows its note through an external rename while another note is open", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await session.host.evaluate(async (path) => {
    await app.vault.create(path, '---\ntitle: "Playwright away"\n---\n\naway body');
  }, at("Away.md"));
  await choose(app, "Playwright away");
  await editor(app).press("End");
  await app.keyboard.type(" local");
  await session.host.evaluate(async (path) => {
    await app.vault.modify(
      app.vault.getAbstractFileByPath(path),
      '---\ntitle: "Playwright away"\n---\n\nEXTERNAL',
    );
  }, at("Away.md"));
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  await choose(app, "Playwright desk");
  await session.host.evaluate(
    async ([from, to]) => {
      await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
    },
    [at("Away.md"), at("Away moved.md")],
  );
  // Returning to the note never adopts the file silently.
  await choose(app, "Playwright away");
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute(
    "title",
    at("Away moved.md"),
  );
  await expect(editor(app)).toHaveValue("away body local");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  expect(await readNote(disk(session, "Away moved.md"))).toMatch(/EXTERNAL$/);
});

// Saves wait at the vault until released, so a rename or create lands while one
// is in flight. The hold is lifted after every test, passed or failed.
const holdSaves = (session) =>
  session.host.evaluate(() => {
    const vault = app.vault;
    vault.__heldProcess = vault.process;
    window.__heldSaves = 0;
    window.__saveGate = new Promise((resolve) => {
      window.__releaseSaves = resolve;
    });
    vault.process = async function (...args) {
      window.__heldSaves += 1;
      await window.__saveGate;
      return vault.__heldProcess.apply(this, args);
    };
  });
const savesHeld = (session) => session.host.evaluate(() => window.__heldSaves ?? 0);
const releaseSaves = (session) =>
  session.host.evaluate(() => {
    window.__releaseSaves?.();
    const vault = app.vault;
    if (vault.__heldProcess) vault.process = vault.__heldProcess;
    delete vault.__heldProcess;
    delete window.__releaseSaves;
  });

test.afterEach(async ({ session }) => {
  await releaseSaves(session);
});

const create = (session, path, title, body) =>
  session.host.evaluate(
    async ([path, text]) => {
      await app.vault.create(path, text);
    },
    [path, `---\ntitle: ${JSON.stringify(title)}\n---\n\n${body}`],
  );
const dismissRecovered = async (page) => {
  const dismiss = page.locator(".fragments-recovered-dismiss");
  while ((await dismiss.count()) > 0) await dismiss.first().click();
};

for (const chain of [false, true]) {
  test(`a note created at ${chain ? "a path the open note passed through" : "the open note's old path"} while its save is in flight stays its own note`, async ({
    app,
    session,
  }) => {
    const at = (path) => `${libraryRoot}/${path}`;
    await create(session, at("Typing.md"), "Playwright typing", "typing body");
    await choose(app, "Playwright typing");
    await editor(app).press("End");
    await holdSaves(session);
    await app.keyboard.type(" X");
    await expect.poll(() => savesHeld(session)).toBeGreaterThan(0);
    // Back to back inside Obsidian, as a sync tool would: the open note moves
    // away (and, in the chain, back), and a new note appears where it was.
    await session.host.evaluate(
      async ([a, b, chain, intruder]) => {
        const move = (from, to) =>
          app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
        await move(a, b);
        if (chain) await move(b, a);
        await app.vault.create(chain ? b : a, intruder);
      },
      [
        at("Typing.md"),
        at("Typing moved.md"),
        chain,
        '---\ntitle: "Playwright intruder"\n---\n\nintruder body',
      ],
    );
    await app.keyboard.type(" more");
    await releaseSaves(session);
    const home = chain ? "Typing.md" : "Typing moved.md";
    await expect(title(app)).toHaveValue("Playwright typing");
    await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute("title", at(home));
    await expect(editor(app)).toHaveValue("typing body X more");
    await expect(editor(app)).toBeFocused();
    await expect.poll(() => readNote(disk(session, home))).toMatch(/typing body X more$/);
    await expect(app.getByRole("button", { name: "Load file version", exact: true })).toHaveCount(
      0,
    );
    const left = chain ? "Typing moved.md" : "Typing.md";
    expect(await readNote(disk(session, left))).toMatch(/intruder body$/);
    await choose(app, "Playwright intruder");
    await expect(editor(app)).toHaveValue("intruder body");
  });
}

test("a draft kept when its renamed note is deleted mid-save returns only to a note re-created at its last path", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await create(session, at("Gone.md"), "Playwright gone", "gone body");
  await choose(app, "Playwright gone");
  await editor(app).press("End");
  await holdSaves(session);
  await app.keyboard.type(" kept");
  await expect.poll(() => savesHeld(session)).toBeGreaterThan(0);
  await session.host.evaluate(
    async ([a, b]) => {
      await app.fileManager.renameFile(app.vault.getAbstractFileByPath(a), b);
      await app.vault.delete(app.vault.getAbstractFileByPath(b));
    },
    [at("Gone.md"), at("Gone moved.md")],
  );
  await releaseSaves(session);
  await expect(
    app.getByText(/unsaved draft of the deleted snippet “Playwright gone” was kept/i),
  ).toBeVisible();
  await expect(app.locator(".fragments-recovered-text")).toHaveValue("gone body kept");
  // The path the note left is not where it was deleted: a note there is its own.
  await create(session, at("Gone.md"), "Playwright new old", "new old body");
  await choose(app, "Playwright new old");
  await expect(editor(app)).toHaveValue("new old body");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toHaveCount(0);
  await expect(app.locator(".fragments-recovered-text")).toHaveValue("gone body kept");
  // A note re-created where it was deleted takes the draft back as a conflict.
  await create(session, at("Gone moved.md"), "Playwright re-created", "re-created body");
  await expect(app.locator(".fragments-recovered")).toHaveCount(0);
  await choose(app, "Playwright re-created");
  await expect(editor(app)).toHaveValue("gone body kept");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  expect(await readNote(disk(session, "Gone moved.md"))).toMatch(/re-created body$/);
  expect(await readNote(disk(session, "Gone.md"))).toMatch(/new old body$/);
  await app.getByRole("button", { name: "Load file version", exact: true }).click();
  await expect(editor(app)).toHaveValue("re-created body");
});

test("a conflicted draft keeps its note when renamed onto a kept draft's path, and its old path stays clean", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await create(session, at("One.md"), "Playwright one", "one body");
  await create(session, at("Two.md"), "Playwright two", "two body");
  await choose(app, "Playwright one");
  await editor(app).press("End");
  await app.keyboard.type(" d1");
  await session.host.evaluate(async (path) => {
    await app.vault.delete(app.vault.getAbstractFileByPath(path));
  }, at("One.md"));
  await expect(
    app.getByText(/unsaved draft of the deleted snippet “Playwright one” was kept/i),
  ).toBeVisible();
  await choose(app, "Playwright two");
  await editor(app).press("End");
  await app.keyboard.type(" local");
  await session.host.evaluate(async (path) => {
    await app.vault.modify(
      app.vault.getAbstractFileByPath(path),
      '---\ntitle: "Playwright two"\n---\n\nEXTERNAL',
    );
  }, at("Two.md"));
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  await choose(app, "Playwright desk");
  await session.host.evaluate(
    async ([from, to]) => {
      await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from), to);
    },
    [at("Two.md"), at("One.md")],
  );
  // The moved note keeps its own conflicted draft; the kept draft stays offered.
  await choose(app, "Playwright two");
  await expect(app.locator(".fragments-title-wrap small")).toHaveAttribute("title", at("One.md"));
  await expect(editor(app)).toHaveValue("two body local");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  await expect(app.locator(".fragments-recovered-text")).toHaveValue("one body d1");
  expect(await readNote(disk(session, "One.md"))).toMatch(/EXTERNAL$/);
  // A note created at the path it left is its own, with no draft.
  await create(session, at("Two.md"), "Playwright fresh", "fresh body");
  await choose(app, "Playwright fresh");
  await expect(editor(app)).toHaveValue("fresh body");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toHaveCount(0);
  await choose(app, "Playwright two");
  await app.getByRole("button", { name: "Load file version", exact: true }).click();
  await expect(editor(app)).toHaveValue("EXTERNAL");
  await dismissRecovered(app);
});

test("undo past the start of the note's text stays in the text and never reopens an old search", async ({
  app,
}) => {
  // Chromium keeps one undo history per window: earlier typing in the list
  // search sits below the note's edits in that history.
  await search(app).click();
  await app.keyboard.type("Playwright zzz", { delay: 10 });
  await expect(row(app, "Playwright desk")).toHaveCount(0);
  await app.keyboard.press("ControlOrMeta+a");
  await app.keyboard.press("Backspace");
  await expect(search(app)).toHaveValue("");
  await row(app, "Playwright desk").click();
  await app.getByRole("button", { name: /^Edit snippet/ }).click();
  await expect(editor(app)).toBeEditable();
  const body = await editor(app).inputValue();
  await editor(app).click();
  await app.keyboard.press("ControlOrMeta+End");
  await app.keyboard.type(" undo one", { delay: 10 });
  await expect(editor(app)).toHaveValue(`${body} undo one`);
  for (let index = 0; index < 12; index++) await app.keyboard.press("ControlOrMeta+z");
  await expect(editor(app)).toBeFocused();
  await expect(editor(app)).toHaveValue(body);
  await expect(search(app)).toHaveValue("");
  for (let index = 0; index < 12; index++) await app.keyboard.press("ControlOrMeta+Shift+z");
  await expect(editor(app)).toBeFocused();
  await expect(search(app)).toHaveValue("");
  await expect(title(app)).toHaveValue("Playwright desk");
  await expect(editor(app)).toHaveValue(`${body} undo one`);
});

test("a kept draft returns at once to a note created at its path while the library pointed elsewhere", async ({
  app,
  session,
}) => {
  const at = (path) => `${libraryRoot}/${path}`;
  await create(session, at("Away gone.md"), "Playwright away gone", "away body");
  await choose(app, "Playwright away gone");
  await editor(app).press("End");
  await app.keyboard.type(" kept");
  await session.host.evaluate(async (path) => {
    await app.vault.delete(app.vault.getAbstractFileByPath(path));
  }, at("Away gone.md"));
  await expect(
    app.getByText(/unsaved draft of the deleted snippet “Playwright away gone” was kept/i),
  ).toBeVisible();
  await session.host.evaluate(async (folder) => {
    await app.vault.createFolder(folder);
    await app.plugins.plugins.fragments.library.changeFolder(folder);
  }, at("Elsewhere"));
  // A file appears at the kept draft's path, outside the library for now.
  await create(session, at("Away gone.md"), "Playwright intruder", "intruder body");
  await expect(app.locator(".fragments-recovered-text")).toHaveValue("away body kept");
  await session.host.evaluate(async (folder) => {
    await app.plugins.plugins.fragments.library.changeFolder(folder);
  }, libraryRoot);
  // The library holds that note again: it takes the draft at once, before
  // any change to the file.
  await expect(app.locator(".fragments-recovered")).toHaveCount(0);
  await choose(app, "Playwright intruder");
  await expect(editor(app)).toHaveValue("away body kept");
  await expect(app.getByRole("button", { name: "Load file version", exact: true })).toBeVisible();
  expect(await readNote(disk(session, "Away gone.md"))).toMatch(/intruder body$/);
  await app.getByRole("button", { name: "Load file version", exact: true }).click();
  await expect(editor(app)).toHaveValue("intruder body");
});
