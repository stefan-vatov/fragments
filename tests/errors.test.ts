import { describe, expect, it } from "vitest";
import { errorText, plainError } from "../src/errors";

describe("plainError", () => {
  it("explains a permission error on a note or a folder without its path", () => {
    expect(plainError("EACCES: permission denied, open '/home/me/vault/Fragments/Note.md'")).toBe(
      "This note is read-only. Check its permissions, then try again.",
    );
    expect(plainError("EPERM: operation not permitted, mkdir '/home/me/vault/Fragments/Go'")).toBe(
      "This folder is read-only. Check its permissions, then try again.",
    );
    expect(plainError("EACCES: permission denied")).toBe(
      "Fragments isn’t allowed to change this file. Check its permissions, then try again.",
    );
  });

  it("explains a read-only drive, a missing note or folder, and a full drive", () => {
    expect(plainError("EROFS: read-only file system, open '/mnt/vault/A.md'")).toBe(
      "The vault’s drive is read-only. Make it writable, then try again.",
    );
    expect(plainError("ENOENT: no such file or directory, open '/v/Fragments/Gone.md'")).toBe(
      "This note no longer exists. It was moved or deleted outside Fragments; copy your text if you need it.",
    );
    expect(
      plainError("ENOENT: no such file or directory, rename '/v/A.md' -> '/v/Shell/A.md'"),
    ).toBe(
      "This note no longer exists. It was moved or deleted outside Fragments; copy your text if you need it.",
    );
    expect(plainError("ENOENT: no such file or directory, scandir '/v/Fragments/Old'")).toBe(
      "This folder no longer exists. It was moved or deleted outside Fragments; copy your text if you need it.",
    );
    expect(plainError("ENOSPC: no space left on device, write")).toBe(
      "The drive is full. Free up some space, then try again.",
    );
  });

  it("keeps the context written before the error", () => {
    expect(
      plainError(
        "The note was renamed, but its title was not saved: EACCES: permission denied, open '/v/Fragments/B.md'",
      ),
    ).toBe(
      "The note was renamed, but its title was not saved: this note is read-only. Check its permissions, then try again.",
    );
  });

  it("leaves other messages alone", () => {
    expect(plainError("That title is too long for a file name.")).toBe(
      "That title is too long for a file name.",
    );
    expect(plainError("EBUSY: resource busy or locked, open '/v/A.md'")).toBe(
      "EBUSY: resource busy or locked, open '/v/A.md'",
    );
    expect(plainError("")).toBe("");
  });
});

describe("errorText", () => {
  it("reads errors and other thrown values without an Error: prefix", () => {
    expect(errorText(new Error("EROFS: read-only file system, open '/v/A.md'"))).toBe(
      "The vault’s drive is read-only. Make it writable, then try again.",
    );
    expect(errorText("Error: The folder “X” does not exist in this vault.")).toBe(
      "The folder “X” does not exist in this vault.",
    );
    expect(errorText(42)).toBe("42");
  });
});
