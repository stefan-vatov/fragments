import { describe, expect, it } from "vitest";
import type { PersistedDraft } from "../src/draft-ledger";
import { parseStoredDrafts } from "../src/settings";

describe("drafts kept in plugin data", () => {
  it("keeps every well-formed draft and skips the rest", () => {
    const drafts = [
      { path: "Fragments/A.md", title: "A", text: "kept" },
      { path: "Fragments/B.md", title: 2, text: "no title" },
      "text",
      null,
      { path: "Fragments/C.md", title: "C", text: "" },
    ] as unknown as PersistedDraft[];
    expect(parseStoredDrafts({ drafts })).toEqual([
      { path: "Fragments/A.md", title: "A", text: "kept" },
      { path: "Fragments/C.md", title: "C", text: "" },
    ]);
  });

  it("reads nothing from missing or malformed data", () => {
    expect(parseStoredDrafts(null)).toEqual([]);
    expect(parseStoredDrafts({})).toEqual([]);
    expect(parseStoredDrafts({ drafts: "x" as unknown as PersistedDraft[] })).toEqual([]);
  });
});
