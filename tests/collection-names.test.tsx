import { describe, expect, it } from "vitest";
import { Result } from "effect";
import { collectionPath, FragmentLibrary } from "../src/library";
import { createTestVault } from "./vault";

const library = async () => {
  const { app, addFile, vault } = createTestVault();
  addFile("Fragments/Note.md", `---\ntitle: Note\n---\n\nBody.\n`, 1_000);
  const fragmentLibrary = new FragmentLibrary(app, { folder: "Fragments" });
  await fragmentLibrary.load();
  return { fragmentLibrary, vault };
};

describe("collection names", () => {
  it("rejects dot and dot-dot segments instead of creating traversal paths", async () => {
    const { fragmentLibrary, vault } = await library();

    await expect(fragmentLibrary.createCollection("..")).rejects.toThrow(/segments/);
    await expect(fragmentLibrary.createCollection("a/../b")).rejects.toThrow(/segments/);
    await expect(fragmentLibrary.createCollection(".")).rejects.toThrow(/segments/);

    expect(vault.getAbstractFileByPath("Fragments/..")).toBeNull();
    expect(vault.getAbstractFileByPath("Fragments/a")).toBeNull();
    expect(fragmentLibrary.collections()).toEqual([]);
  });

  it("still creates ordinary nested collections", async () => {
    const { fragmentLibrary, vault } = await library();

    await fragmentLibrary.createCollection("work/reports");

    expect(vault.getAbstractFileByPath("Fragments/work/reports")).not.toBeNull();
    expect(fragmentLibrary.collections()).toEqual(["work", "work/reports"]);
  });

  it("still rejects an empty name", async () => {
    const { fragmentLibrary } = await library();

    await expect(fragmentLibrary.createCollection("   ")).rejects.toThrow(/collection name/);
  });

  it("refuses a collection that exists with any capitalisation", async () => {
    const { fragmentLibrary, vault } = await library();
    await fragmentLibrary.createCollection("Shell");

    await expect(fragmentLibrary.createCollection("shell")).rejects.toThrow(
      "A collection named “Shell” already exists.",
    );
    await expect(fragmentLibrary.createCollection("Shell")).rejects.toThrow(/already exists/);
    expect(vault.getAbstractFileByPath("Fragments/shell")).toBeNull();
    expect(fragmentLibrary.collections()).toEqual(["Shell"]);
  });

  it("nests under an existing parent with the parent's spelling", async () => {
    const { fragmentLibrary, vault } = await library();
    await fragmentLibrary.createCollection("Shell");

    await expect(fragmentLibrary.createCollection("shell/Docker")).resolves.toBe("Shell/Docker");
    expect(vault.getAbstractFileByPath("Fragments/Shell/Docker")).not.toBeNull();
    expect(fragmentLibrary.collections()).toEqual(["Shell", "Shell/Docker"]);
  });

  it("reports characters and device names Windows refuses instead of renaming them", async () => {
    const { fragmentLibrary } = await library();

    // Every refusal is a sentence that ends with a full stop.
    await expect(fragmentLibrary.createCollection("Notes: draft?")).rejects.toMatchObject({
      message: 'Collection names can’t contain \\ : * ? " < > |.',
    });
    await expect(fragmentLibrary.createCollection("con")).rejects.toThrow(
      "“con” is reserved on Windows.",
    );
    await expect(fragmentLibrary.createCollection(".hidden")).rejects.toThrow(/start with “.”/);
    await expect(fragmentLibrary.createCollection("trail.")).rejects.toThrow(/end with “.”/);
    expect(fragmentLibrary.collections()).toEqual([]);
  });
});

describe("collectionPath", () => {
  const path = (name: string, existing: string[] = []) =>
    Result.match(collectionPath(name, existing), {
      onFailure: (error) => `error: ${error.message}`,
      onSuccess: (value) => value,
    });

  it("trims segments and drops empty ones", () => {
    expect(path(" /Docker/ Compose /")).toBe("Docker/Compose");
    expect(path(" / ")).toBe("error: Enter a collection name.");
  });

  it("compares with existing collections without case", () => {
    expect(path("shell", ["Shell"])).toBe("error: A collection named “Shell” already exists.");
    expect(path("SHELL/git", ["Shell", "Shell/Git"])).toBe(
      "error: A collection named “Shell/Git” already exists.",
    );
    expect(path("shell/docker", ["Shell", "Shell/Git"])).toBe("Shell/docker");
    expect(path("shell/git/deep", ["Shell", "Shell/Git"])).toBe("Shell/Git/deep");
    expect(path("Shellfish", ["Shell"])).toBe("Shellfish");
  });

  it("refuses each character Windows forbids", () => {
    for (const character of ["\\", ":", "*", "?", '"', "<", ">", "|"])
      expect(path(`a${character}b`)).toMatch(/^error: Collection names can’t contain/);
  });

  it("refuses reserved device names in any segment, with or without an extension", () => {
    expect(path("con")).toBe("error: “con” is reserved on Windows.");
    expect(path("Work/LPT1")).toBe("error: “LPT1” is reserved on Windows.");
    expect(path("nul.txt")).toBe("error: “nul.txt” is reserved on Windows.");
    expect(path("console")).toBe("console");
    expect(path("com10")).toBe("com10");
  });

  it("refuses segments Obsidian would hide or Windows would rename", () => {
    const hidden = "error: Collection names can’t start with “.”; Obsidian hides those folders.";
    const trailing = "error: Collection names can’t end with “.” or a space; Windows removes them.";
    expect(path(".hidden")).toBe(hidden);
    expect(path("Work/.git")).toBe(hidden);
    expect(path("...")).toBe(hidden);
    expect(path("trail.")).toBe(trailing);
    expect(path("Work/trail. ")).toBe(trailing);
    expect(path("a .")).toBe(trailing);
    expect(path("a.\u00a0")).toBe(trailing);
    // Dots inside a name stay allowed, and "." and ".." keep their own message.
    expect(path("Notes v1.2")).toBe("Notes v1.2");
    expect(path("a.b/c")).toBe("a.b/c");
    expect(path("..")).toMatch(/segments/);
  });

  it("keeps the traversal and length limits", () => {
    expect(path("a/../b")).toMatch(/segments/);
    expect(path("x".repeat(201))).toMatch(/200 bytes/);
    // The limit is in bytes: 67 Japanese letters are 201 bytes.
    expect(path("あ".repeat(67))).toMatch(/200 bytes/);
    expect(path("あ".repeat(66))).not.toMatch(/^error/);
    expect(path("x".repeat(200))).toBe("x".repeat(200));
  });
});
