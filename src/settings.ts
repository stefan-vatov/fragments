import {
  App,
  FuzzySuggestModal,
  Notice,
  PluginSettingTab,
  Setting,
  type FuzzyMatch,
  type TextComponent,
} from "obsidian";
import { Data, Effect, Result, Option, Schema } from "effect";
import { errorText } from "./errors";
import { FolderSuggest } from "./folder-suggest";
import type { LibrarySettings } from "./library";
import type { PersistedDraft } from "./draft-ledger";
import type FragmentsPlugin from "./main";

/** A settings action that rejected; `cause` is what it rejected with. */
class SettingsActionError extends Data.TaggedError("SettingsActionError")<{
  readonly cause: unknown;
}> {}

const attempt = <A>(operation: () => Promise<A>): Promise<Result.Result<A, SettingsActionError>> =>
  Effect.runPromise(
    Effect.result(
      Effect.tryPromise({
        try: operation,
        catch: (cause) => new SettingsActionError({ cause }),
      }),
    ),
  );

type SnippetFont = "monospace" | "text" | "interface" | "serif" | "custom";

export interface FragmentsSettings extends LibrarySettings {
  snippetFont: SnippetFont;
  customSnippetFont: string;
}

export const DEFAULT_SETTINGS: FragmentsSettings = {
  folder: "Fragments",
  snippetFont: "monospace",
  customSnippetFont: "",
};

const decodeStoredString = Schema.decodeUnknownOption(Schema.String);
const decodeStoredFont = Schema.decodeUnknownOption(
  Schema.Literals(["monospace", "text", "interface", "serif", "custom"]),
);

/**
 * `data.json` is user-editable, so the stored object is not trustworthy even
 * though it is typed as settings once loaded. Decode each field at this one
 * boundary; a field whose stored type is wrong is dropped (so its default
 * applies) without discarding the fields that are still valid.
 */
export function parseStoredSettings(
  stored: Partial<FragmentsSettings> | null | undefined,
): Partial<FragmentsSettings> {
  if (!stored) return {};
  const result: Partial<FragmentsSettings> = {};
  const folder = Option.getOrUndefined(decodeStoredString(stored.folder));
  if (folder !== undefined) result.folder = folder;
  const snippetFont = Option.getOrUndefined(decodeStoredFont(stored.snippetFont));
  if (snippetFont !== undefined) result.snippetFont = snippetFont;
  const customSnippetFont = Option.getOrUndefined(decodeStoredString(stored.customSnippetFont));
  if (customSnippetFont !== undefined) result.customSnippetFont = customSnippetFont;
  return result;
}

const decodeStoredDrafts = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));
const decodeStoredDraft = Schema.decodeUnknownOption(
  Schema.Struct({ path: Schema.String, title: Schema.String, text: Schema.String }),
);

/**
 * The drafts a previous session kept in `data.json`. The file is
 * user-editable: an entry that is not a draft is skipped, and the others are
 * kept.
 */
export function parseStoredDrafts(
  stored: { drafts?: readonly PersistedDraft[] } | null | undefined,
): PersistedDraft[] {
  const entries = Option.getOrElse(
    decodeStoredDrafts(stored?.drafts),
    () => [] as readonly unknown[],
  );
  return entries.flatMap((entry) => Option.toArray(decodeStoredDraft(entry)));
}

interface FontChoice {
  label: string;
  font: SnippetFont;
  family?: string;
}

const BUILT_IN_FONTS: FontChoice[] = [
  { label: "Obsidian monospace", font: "monospace" },
  { label: "Obsidian text", font: "text" },
  { label: "Obsidian interface", font: "interface" },
  { label: "Serif", font: "serif" },
];

function quotedFontFamily(family: string): string {
  return `"${family.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}", var(--font-monospace), monospace`;
}

class SnippetFontModal extends FuzzySuggestModal<FontChoice> {
  constructor(
    app: App,
    private readonly choices: FontChoice[],
    private readonly choose: (choice: FontChoice) => void,
  ) {
    super(app);
    this.setPlaceholder("Search installed fonts…");
    this.emptyStateText = "No matching fonts";
  }

  getItems(): FontChoice[] {
    return this.choices;
  }

  getItemText(choice: FontChoice): string {
    return choice.label;
  }

  renderSuggestion(match: FuzzyMatch<FontChoice>, el: HTMLElement): void {
    super.renderSuggestion(match, el);
    if (match.item.family) el.style.fontFamily = quotedFontFamily(match.item.family);
  }

  onChooseItem(choice: FontChoice): void {
    this.choose(choice);
  }
}

export function snippetFontFamily(
  settings: Pick<FragmentsSettings, "snippetFont" | "customSnippetFont">,
): string {
  switch (settings.snippetFont) {
    case "text":
      return "var(--font-text), sans-serif";
    case "interface":
      return "var(--font-interface), sans-serif";
    case "serif":
      return 'Georgia, "Times New Roman", serif';
    case "custom":
      return settings.customSnippetFont.trim()
        ? quotedFontFamily(settings.customSnippetFont.trim())
        : "var(--font-monospace), monospace";
    case "monospace":
      return "var(--font-monospace), monospace";
  }
  return "var(--font-monospace), monospace";
}

export class FragmentsSettingTab extends PluginSettingTab {
  private folderSuggest: FolderSuggest | undefined;
  private folderUpdate: Promise<void> | null = null;

  constructor(
    app: App,
    private readonly plugin: FragmentsPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    this.folderSuggest?.close();
    containerEl.empty();

    new Setting(containerEl).setName("Library").setHeading();
    new Setting(containerEl)
      .setName("Fragments folder")
      .setDesc("Choose an existing vault folder. Subfolders become collections.")
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.folder).setValue(this.plugin.settings.folder);
        this.folderSuggest = new FolderSuggest(this.app, text.inputEl, () => {
          void this.updateFolder(text);
        });
        text.inputEl.addEventListener("change", () => void this.updateFolder(text));
        text.inputEl.addEventListener("keydown", (event) => {
          if (event.key === "Enter") text.inputEl.blur();
        });
      });

    new Setting(containerEl).setName("Appearance").setHeading();
    new Setting(containerEl)
      .setName("Snippet font")
      .setDesc("Used for Markdown editing and preview in Fragments.")
      .addButton((button) => {
        const selected = BUILT_IN_FONTS.find(
          (choice) => choice.font === this.plugin.settings.snippetFont,
        );
        button
          .setButtonText(selected?.label || this.plugin.settings.customSnippetFont || "Choose font")
          .onClick(() => void this.openFontPicker());
        button.buttonEl.style.fontFamily = snippetFontFamily(this.plugin.settings);
      });
  }

  hide(): void {
    this.folderSuggest?.close();
    this.folderSuggest = undefined;
    super.hide();
  }

  private updateFolder(text: TextComponent): Promise<void> {
    // A suggestion can fire while the previous change is still reloading; two
    // concurrent changes would race their settings saves and leave the field
    // disagreeing with the loaded library.
    if (this.folderUpdate) {
      this.folderSuggest?.close();
      text.setValue(this.plugin.settings.folder);
      return this.folderUpdate;
    }
    // The popup would otherwise stay attached while the field is disabled.
    this.folderSuggest?.close();
    this.folderUpdate = this.applyFolder(text).finally(() => {
      this.folderUpdate = null;
    });
    return this.folderUpdate;
  }

  private async applyFolder(text: TextComponent): Promise<void> {
    // The field can be rewritten while this waits, so hold the requested value.
    const requested = text.getValue();
    if (requested === this.plugin.settings.folder) return;
    const previous = this.plugin.settings.folder;
    text.inputEl.disabled = true;
    const flushed = await attempt(() => this.plugin.flushDrafts());
    if (Result.isFailure(flushed)) {
      text.inputEl.disabled = false;
      text.setValue(previous);
      new Notice(
        `Save the open draft before changing the Fragments folder: ${errorText(flushed.failure.cause)}`,
      );
      return;
    }
    await (async () => {
      const changed = await attempt(async () => {
        await this.plugin.library.changeFolder(requested);
        await this.plugin.saveSettings();
        text.setValue(this.plugin.settings.folder);
      });
      if (Result.isFailure(changed)) {
        const restored = await attempt(() => this.plugin.library.changeFolder(previous));
        if (Result.isFailure(restored)) {
          new Notice(`Could not reload the previous library: ${errorText(restored.failure.cause)}`);
        }
        text.setValue(previous);
        new Notice(`Could not change the Fragments folder: ${errorText(changed.failure.cause)}`);
      }
    })().finally(() => {
      text.inputEl.disabled = false;
    });
  }

  private async openFontPicker(): Promise<void> {
    const fontWindow = window as Window & {
      queryLocalFonts?: () => Promise<{ family: string }[]>;
    };
    let families: string[] = [];
    if (fontWindow.queryLocalFonts) {
      const query = fontWindow.queryLocalFonts;
      const result = await attempt(() => query.call(fontWindow));
      if (Result.isSuccess(result)) {
        families = [...new Set(result.success.map((font) => font.family).filter(Boolean))].sort(
          (a, b) => a.localeCompare(b),
        );
      } else {
        new Notice(`Could not list installed fonts: ${errorText(result.failure.cause)}`);
      }
    }
    const choices = [
      ...BUILT_IN_FONTS,
      ...families.map((family): FontChoice => ({ label: family, font: "custom", family })),
    ];
    if (this.plugin.settings.snippetFont === "custom" && this.plugin.settings.customSnippetFont) {
      const family = this.plugin.settings.customSnippetFont;
      if (!families.includes(family)) choices.push({ label: family, font: "custom", family });
    }
    new SnippetFontModal(this.app, choices, (choice) => void this.updateFont(choice)).open();
  }

  private async updateFont(choice: FontChoice): Promise<void> {
    const previousFont = this.plugin.settings.snippetFont;
    const previousFamily = this.plugin.settings.customSnippetFont;
    this.plugin.settings.snippetFont = choice.font;
    if (choice.family) this.plugin.settings.customSnippetFont = choice.family;
    const result = await attempt(() => this.plugin.saveSettings());
    if (Result.isFailure(result)) {
      this.plugin.settings.snippetFont = previousFont;
      this.plugin.settings.customSnippetFont = previousFamily;
      new Notice(`Could not save the snippet font: ${errorText(result.failure.cause)}`);
    }
    this.display();
  }
}
