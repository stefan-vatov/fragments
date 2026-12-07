import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  collectionOf,
  movedCollection,
  survivingScope,
  vanishedCollection,
} from "../src/collection-scope";

describe("collectionOf", () => {
  it("names a folder inside the library relative to its root", () => {
    expect(collectionOf("Fragments", "Fragments/Python")).toEqual(Option.some("Python"));
    expect(collectionOf("Fragments", "Fragments/Python/Async")).toEqual(
      Option.some("Python/Async"),
    );
  });

  it("names nothing for the root itself or a folder outside it", () => {
    expect(collectionOf("Fragments", "Fragments")).toEqual(Option.none());
    expect(collectionOf("Fragments", "FragmentsOld/Python")).toEqual(Option.none());
    expect(collectionOf("Fragments", "Python")).toEqual(Option.none());
  });
});

describe("movedCollection", () => {
  it("follows the moved collection and its descendants", () => {
    expect(movedCollection("Python", "Python", "Py")).toEqual(Option.some("Py"));
    expect(movedCollection("Python/Async", "Python", "Py")).toEqual(Option.some("Py/Async"));
    expect(movedCollection("A/B", "A/B", "C/B")).toEqual(Option.some("C/B"));
  });

  it("leaves other collections alone, including a shared name prefix", () => {
    expect(movedCollection("Pythonic", "Python", "Py")).toEqual(Option.none());
    expect(movedCollection("Rust", "Python", "Py")).toEqual(Option.none());
    expect(movedCollection("A", "A/B", "C")).toEqual(Option.none());
  });
});

describe("vanishedCollection", () => {
  const collection = (value: string) => ({ kind: "collection" as const, value });

  it("reports a collection scope listed before and gone now", () => {
    expect(vanishedCollection(collection("X"), ["X", "Y"], ["Y"])).toEqual(Option.some("X"));
  });

  it("ignores a scope still listed, never listed, or not a collection", () => {
    expect(vanishedCollection(collection("X"), ["X"], ["X"])).toEqual(Option.none());
    expect(vanishedCollection(collection("X"), [], [])).toEqual(Option.none());
    expect(vanishedCollection({ kind: "all" }, ["X"], [])).toEqual(Option.none());
    expect(vanishedCollection({ kind: "tag", value: "X" }, ["X"], [])).toEqual(Option.none());
    expect(vanishedCollection({ kind: "collection" }, ["X"], [])).toEqual(Option.none());
  });
});

describe("survivingScope", () => {
  it("falls back to the nearest parent that still exists", () => {
    expect(survivingScope("A/B/C", ["A", "A/B"])).toEqual({ kind: "collection", value: "A/B" });
    expect(survivingScope("A/B/C", ["A"])).toEqual({ kind: "collection", value: "A" });
  });

  it("falls back to All snippets when no parent is left", () => {
    expect(survivingScope("A/B", ["B"])).toEqual({ kind: "all" });
    expect(survivingScope("A", ["A/B"])).toEqual({ kind: "all" });
    expect(survivingScope("A", [])).toEqual({ kind: "all" });
  });
});
