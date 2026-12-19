# Fragments

Fragments is an Obsidian backed snippet app. It opens in a reusable app window on desktop and a tab on mobile. Each snippet is an ordinary Markdown note under a vault folder. YAML frontmatter stores `tags`, `starred`, `language`, and optional `title`; the Markdown body is the snippet. The files remain editable in Obsidian or any text editor.

## Use

Install the plugin in `<vault>/.obsidian/plugins/fragments`, enable it under Community plugins, and run **Fragments: Open** or click the ribbon icon. Open **Obsidian Settings → Community plugins → Fragments** to choose the library folder and the font used for snippet editing and preview. The folder field suggests existing vault folders as you type, and the font picker lets you search fonts installed on your desktop (on mobile it offers the built-in choices only). The default folder is `Fragments`; its subfolders become collections.

The app supports search across titles, tags, collections, and note bodies; Starred and Recent views; collection and tag filtering; syntax-highlighted editing and preview; copy; rename; move; and trash. When a rename or move would duplicate a snippet name, Fragments adds an available suffix such as `(1)` or `(2)`. The search button after the snippet title (or `/` while you are not typing in a field) opens a search of titles and tags across the entire library, even while a collection or tag is selected; Escape closes it and returns focus to where you were. **Starred** lists snippets you marked; **Recent** lists snippets whose note file was modified in the last 30 days (the file's modified time, so metadata-only edits also count). Use the list search to search within the current view, including note bodies. Both fields use the same fuzzy title and tag matching. New snippets use **Plain text**. Choose a language with the searchable Language field to highlight code in both Edit and Preview. Choose **Markdown** to highlight its source in Edit and render formatted Markdown in Preview. The editor opens beside a scratchpad for drafting or pasting text. Toggle **Scratchpad** beside Edit and Preview to give the snippet the full width. In a window shorter than 520 px the scratchpad starts collapsed; once you toggle it, your choice stands for the rest of the session. Its text is shared across snippets and saved as `_fragments-scratchpad.md` in the selected Fragments folder, so it survives closing the window. The scratchpad file stays out of the snippet list. Open the command palette with Ctrl+K (⌘K on macOS) or its button beside the Fragments name (in the top bar on narrow screens); when what you type is not a snippet's title, its **New snippet** command creates one with that title, save with Ctrl+S (⌘S on macOS), switch between Edit and Preview with Ctrl+E (⌘E on macOS), and move between the navigation, list, editor and open scratchpad with F6 (Shift+F6 goes back) while Fragments is focused. Edits also save after a short pause. Fragments reads changes made to the Markdown files outside the app and avoids overwriting a note changed while a draft was open.

## Install with BRAT

Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat) in Obsidian. Run **BRAT: Add a beta plugin for testing** and enter `stefan-vatov/fragments`. BRAT installs the latest release and updates Fragments when a new release appears.

Each release attaches `manifest.json`, `main.js`, and `styles.css` as separate assets. For a manual install, place those three files in `<vault>/.obsidian/plugins/fragments/`, reload Obsidian, and enable Fragments under Community plugins.

## Releases

Push Conventional Commits to `main` to publish automatically. `fix:` creates a patch release, `feat:` creates a minor release, and a breaking change creates a major release. The release workflow checks the project, keeps the versions in `package.json`, `manifest.json`, and `versions.json` aligned, builds `main.js`, writes `CHANGELOG.md`, and publishes the three Obsidian assets. A repository administrator must allow GitHub Actions to write contents.

Run `pnpm run release:dry-run` to inspect the next release without publishing.

## Development

Node 22 and pnpm 10 are required (see `engines` and `.nvmrc`).

```bash
pnpm install
pnpm run dev
```

The production build (`pnpm run build`) produces `main.js` in the repository root. `pnpm run dev`
writes its watch bundle to `build/main.js` so a checkout symlinked into a vault is not redeployed on
every save; run `FRAGMENTS_BUILD_OUTFILE=main.js pnpm run dev` to hot-reload the symlinked vault. The plugin requires `manifest.json`, `main.js`, and `styles.css`. The local workbench vault is `../test-vault` and its plugin directory is symlinked to this repository at `../test-vault/.obsidian/plugins/fragments`. Open that vault in Obsidian and enable Fragments. Changes to `main.js` or `styles.css` can be reloaded with Hot Reload if installed; reload Obsidian after changing the manifest.

Run automated checks with an isolated build destination as shown in [the local testing guide](docs/local-testing.md#verify-it-works). Automated Obsidian tests use a disposable vault and profile: Linux runs on an isolated Xvfb display, and macOS uses a dedicated GUI test runner or login session. Tests must not open windows on your normal desktop. Build into that session with `FRAGMENTS_BUILD_OUTFILE` so testing cannot hot-reload a plugin linked into your normal vault. Playwright attaches to the real Obsidian renderer over CDP; no Playwright browser download is needed. Use `node scripts/run-e2e.mjs --serve` inside the isolated display to keep an exploratory session open, then `pnpm run test:e2e` to attach the scenarios. The E2E workflow runs them on Linux and macOS. For setup, semantic locators, traces, and cleanup, follow [the local testing guide](docs/local-testing.md).

`pnpm install` also installs git hooks with [prek](https://prek.j178.dev) (`prek.toml`); CI skips this step. A commit checks merge markers, case conflicts, large files, JSON, private keys, and Oxfmt formatting. A push scans the pushed commits for secrets with Betterleaks (`.betterleaks.toml`) runs `pnpm run check` with the bundle built in a temporary directory, so the root `main.js` stays untouched, and runs `pnpm run test:tear`, which races the library's writes with [tear](https://www.npmjs.com/package/@anomaly/tear) for `TEAR_TIME` (10 seconds unless set) and needs [Bun](https://bun.sh) on `PATH`.

No note content leaves the vault. Fragments has no telemetry or network calls.

## License

MIT — see [LICENSE](LICENSE).
